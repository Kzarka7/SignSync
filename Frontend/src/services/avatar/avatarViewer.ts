// three.js viewer + player for the signing avatar. Implements AvatarEngine.
// Resting motion renders at a lower cadence, and holds still while sign
// recognition runs (setStill), so the camera models keep the CPU/GPU.
import {
  AnimationAction, AnimationClip, AnimationMixer, AnimationUtils, Bone, Clock, DirectionalLight, Group,
  HemisphereLight, LoopOnce, Plane, LoopRepeat, MathUtils, Object3D, PerspectiveCamera, Scene, Vector3, WebGLRenderer,
} from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { AvatarAsset } from './avatarAsset'
import type { AvatarEngine, AvatarPlayOptions, AvatarView } from './avatarEngine'
import { planSequence, RestingBreath, SequenceRunner, REST_FADE, type ClipTiming, type RunnerStep, type Segment } from './avatarSequence'

const FOV = 26
const MAX_PIXEL_RATIO = 1.5

export class AvatarViewer implements AvatarEngine {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.05, 20)
  private readonly holder = new Group()
  private readonly model: Object3D
  private readonly mixer: AnimationMixer
  private readonly clock = new Clock(false)
  private readonly timing: Record<string, ClipTiming>
  private readonly idle: AnimationAction
  private readonly altClips = new Map<string, AnimationClip>()
  private readonly frame = { center: new Vector3(), height: 1, waist: 0, width: 1, forward: new Vector3(0, 0, 1), right: new Vector3(-1, 0, 0) }
  private current: { action: AnimationAction; label: string } | null = null
  private retiring: { action: AnimationAction; at: number }[] = []
  private runner: SequenceRunner | null = null
  private options: AvatarPlayOptions | null = null
  private speed = 1
  private view: AvatarView = 'front'
  private zoom = 1
  private visible = true
  private raf = 0
  private disposed = false
  private readonly chest: Object3D | undefined
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private readonly breath = new RestingBreath()

  constructor(readonly canvas: HTMLCanvasElement, private readonly asset: AvatarAsset) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO))

    this.model = cloneSkinned(asset.scene)
    this.chest = this.model.getObjectByName('chest')
    this.holder.add(this.model)
    this.scene.add(this.holder)
    this.scene.add(new HemisphereLight(0xffffff, 0x9aa7b4, 1.6))
    const key = new DirectionalLight(0xffffff, 1.8)
    const fill = new DirectionalLight(0xffffff, 0.6)
    this.scene.add(key, fill)

    this.timing = Object.fromEntries(Object.entries(asset.manifest.clips)
      .filter(([label]) => asset.clips.has(label))
      .map(([label, c]) => [label, { duration: c.duration, leadIn: c.leadIn, leadOut: c.leadOut }]))

    this.mixer = new AnimationMixer(this.model)
    // Idle = the relaxed pose every clip starts from (frame 0 of the first clip).
    const first = asset.clips.values().next().value as AnimationClip
    const idleClip = AnimationUtils.subclip(first, 'idle', 0, 1, 30)
    idleClip.duration = 1  // one keyframe: holds the pose; a 0-length clip would loop on NaN
    this.idle = this.mixer.clipAction(idleClip)
    this.idle.setLoop(LoopRepeat, Infinity).play()
    this.mixer.update(0)

    this.measureFrame(key, fill)
    this.applyView()
    this.reducedMotion.addEventListener('change', this.wake)
    this.wake()
  }

  // ---- AvatarEngine -------------------------------------------------------

  has(label: string) {
    return label in this.timing
  }

  play(labels: readonly string[], options: AvatarPlayOptions) {
    const { segments, missing } = planSequence(labels, this.timing)
    this.options = options
    this.speed = options.speed
    this.runner = new SequenceRunner(segments, options.loop ?? false)
    this.apply(this.runner.start())
    this.wake()
    return { missing }
  }

  stop() {
    this.runner = null
    this.options = null
    this.rest(REST_FADE)
    this.wake()
  }

  setSpeed(speed: number) {
    this.speed = speed
  }

  // ---- display ------------------------------------------------------------

  setMirror(mirror: boolean) {
    this.holder.scale.x = mirror ? -1 : 1  // three.js flips face winding for negative scale
    this.renderOnce()
  }

  setView(view: AvatarView) {
    this.view = view
    this.applyView()
    this.renderOnce()
  }

  /** Above 1 the figure fills more of the box (the Live stage); the waist stays on the bottom edge. */
  setZoom(zoom: number) {
    this.zoom = Math.max(0.5, zoom)
    this.applyView()
    this.renderOnce()
  }

  /** Sign recognition is running: finish the current breath, then stop drawing until a reply or until it is off. */
  setStill(still: boolean) {
    this.breath.still = still
    this.wake()
  }

  setVisible(visible: boolean) {
    this.visible = visible
    if (visible) this.wake()
  }

  resize(width: number, height: number) {
    if (width <= 0 || height <= 0) return
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.applyView()
    this.renderOnce()
  }

  dispose() {
    this.disposed = true
    this.reducedMotion.removeEventListener('change', this.wake)
    cancelAnimationFrame(this.raf)
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.model)
    this.renderer.dispose()
  }

  // ---- internals ----------------------------------------------------------

  private apply(step: RunnerStep) {
    for (const command of step.commands) {
      if (command.type === 'play') this.playSegment(command.segment)
      else this.rest(command.fade)
    }
    for (const event of step.events) {
      if (event.type === 'signStart') this.options?.onSignStart?.(event.index)
      else {
        const done = this.options?.onFinished
        this.runner = null
        this.options = null
        done?.()
      }
    }
  }

  private playSegment(segment: Segment) {
    const action = this.actionFor(segment.label)
    action.reset()
    action.setLoop(LoopOnce, 1)
    action.clampWhenFinished = true
    action.time = segment.from
    action.play()
    const previous = this.current?.action ?? this.idle
    if (previous === this.idle) this.idle.reset().play()
    previous.crossFadeTo(action, segment.fade, false)
    if (this.current) this.retire(this.current.action, segment.fade)
    this.current = { action, label: segment.label }
  }

  private rest(fade: number) {
    if (!this.current) return
    this.idle.reset().play()
    this.current.action.crossFadeTo(this.idle, fade, false)
    this.retire(this.current.action, fade)
    this.current = null
  }

  /** A repeated sign (AGAIN AGAIN) can't crossfade an action into itself: use a copy of the clip. */
  private actionFor(label: string) {
    let clip = this.asset.clips.get(label) as AnimationClip
    if (this.current?.label === label && this.mixer.existingAction(clip) === this.current.action) {
      if (!this.altClips.has(label)) this.altClips.set(label, clip.clone())
      clip = this.altClips.get(label) as AnimationClip
    }
    return this.mixer.clipAction(clip)
  }

  private retire(action: AnimationAction, fade: number) {
    this.retiring.push({ action, at: this.mixer.time + fade + 0.05 })
  }

  private readonly wake = () => {
    if (this.disposed || this.raf || !this.visible) return
    this.clock.start()
    this.raf = requestAnimationFrame(this.tick)
  }

  private readonly tick = (now: number) => {
    this.raf = 0
    if (this.disposed || !this.visible) return
    if (!this.runner && !this.current && !this.retiring.length && this.chest && !this.reducedMotion.matches && this.breath.wanted) {
      const lift = this.breath.step(now)
      if (lift !== null) {
        const y = this.chest.position.y
        this.chest.position.y = y + lift
        this.renderOnce()
        this.chest.position.y = y
      }
      if (this.breath.wanted) this.raf = requestAnimationFrame(this.tick)
      else this.clock.stop()
      return
    }
    if (this.breath.active) {
      this.clock.start()
      this.breath.reset()
    }
    const dt = Math.min(this.clock.getDelta(), 0.1) * this.speed
    if (this.runner) this.apply(this.runner.update(dt))
    this.mixer.update(dt)
    this.retiring = this.retiring.filter(r => {
      if (this.mixer.time < r.at) return true
      if (r.action !== this.current?.action) r.action.stop()
      return false
    })
    this.renderer.render(this.scene, this.camera)
    const moving = this.runner !== null || this.retiring.length > 0
    if ((moving || (this.chest && !this.reducedMotion.matches && this.breath.wanted)) && this.visible) this.raf = requestAnimationFrame(this.tick)
    else this.clock.stop()
  }

  private renderOnce() {
    if (this.disposed) return
    this.renderer.render(this.scene, this.camera)
  }

  /** Framing from the skeleton (head to hips), so a reshaped mannequin still fits. */
  private measureFrame(key: DirectionalLight, fill: DirectionalLight) {
    this.model.updateMatrixWorld(true)
    const bones = new Map<string, Bone>()
    this.model.traverse(o => { if ((o as Bone).isBone) bones.set(o.name, o as Bone) })
    const pos = (name: string) => bones.get(name)?.getWorldPosition(new Vector3())
    const head = pos('head')
    const pelvis = pos('pelvis')
    const either = (a: string, b: string) => pos(a) ?? pos(b)
    if (head && pelvis) {
      const torso = Math.max(0.2, head.y - pelvis.y)
      // Show the upper body only: the view ends at the waist (the spine bone,
      // about 5 cm above the top of the briefs), and nothing below it is ever
      // drawn (clipping plane), whatever the camera angle or panel shape.
      // Resting hands hang below it and are cut off; that is intended.
      const waist = pos('spine')?.y ?? pelvis.y + 0.15 * torso
      const top = head.y + 0.6 * torso  // room for hands raised above the head
      this.frame.waist = waist
      this.frame.center.set(pelvis.x, (top + waist) / 2, pelvis.z)
      this.frame.height = top - waist
      this.frame.width = 1.5 * torso  // signs reach out to the sides
      this.renderer.clippingPlanes = [new Plane(new Vector3(0, 1, 0), -waist)]
    }
    // Facing: square to the hip line (thighs), so the camera looks straight at
    // the chest. The feet are splayed (about 4.7 deg each), so a single foot's
    // direction turned the view. The toes only decide front vs back.
    const thighL = either('thighL', 'thigh.L')
    const thighR = either('thighR', 'thigh.R')
    const toes = [either('toeL', 'toe.L'), either('toeR', 'toe.R')]
    const feet = [either('footL', 'foot.L'), either('footR', 'foot.R')]
    const up = new Vector3(0, 1, 0)
    if (thighL && thighR) {
      const forward = thighL.clone().sub(thighR).setY(0).cross(up)
      if (forward.lengthSq() > 1e-8) {
        forward.normalize()
        if (toes[0] && toes[1] && feet[0] && feet[1]) {
          const toeDir = toes[0].clone().add(toes[1]).sub(feet[0]).sub(feet[1]).setY(0)
          if (toeDir.dot(forward) < 0) forward.negate()
        }
        this.frame.forward.copy(forward)
      }
    }
    this.frame.right.copy(this.frame.forward).cross(new Vector3(0, 1, 0)).normalize()
    const c = this.frame.center
    key.position.copy(c).addScaledVector(this.frame.forward, 2).addScaledVector(this.frame.right, -1).add(new Vector3(0, 1.5, 0))
    key.target.position.copy(c)
    fill.position.copy(c).addScaledVector(this.frame.forward, 1.5).addScaledVector(this.frame.right, 1.5)
    fill.target.position.copy(c)
    this.scene.add(key.target, fill.target)
  }

  private applyView() {
    const { center, height, width, waist, forward, right } = this.frame
    const tan = Math.tan(MathUtils.degToRad(FOV / 2))
    const vertical = height / 2 / tan
    const horizontal = width / 2 / tan / Math.max(this.camera.aspect, 0.01)
    // Zoom trims head room only; the width (signs reach out) is never cut.
    const distance = Math.max(vertical / this.zoom, horizontal) * 1.05
    // Level camera whose bottom edge sits on the waist: a wide panel shows
    // more room above the head, never more below the waist.
    const target = new Vector3(center.x, waist + distance * tan, center.z)
    const dir = this.view === 'side' ? right : forward
    this.camera.position.copy(target).addScaledVector(dir, distance)
    this.camera.lookAt(target)
    this.camera.updateProjectionMatrix()
  }
}
