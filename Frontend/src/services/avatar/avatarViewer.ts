// three.js viewer + player for the signing avatar. Implements AvatarEngine.
// Resting motion renders at a lower cadence, and holds still while sign
// recognition runs (setStill), so the camera models keep the CPU/GPU.
import {
  AnimationAction, AnimationClip, AnimationMixer, AnimationUtils, Bone, Clock, DirectionalLight, Group,
  HemisphereLight, LoopOnce, Plane, LoopRepeat, MathUtils, Object3D, PerspectiveCamera, Scene, Vector3, WebGLRenderer,
} from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { AvatarAsset } from './avatarAsset'
import type { AvatarEngine, AvatarFraming, AvatarPlayOptions, AvatarView } from './avatarEngine'
import { distanceFor, easeStep, restingRoom, type FigurePoint } from './avatarFraming'
import {
  planSequence, PoseMix, RestingBreath, SequenceRunner, REST_FADE,
  type ClipMoment, type ClipTiming, type RunnerStep, type Segment,
} from './avatarSequence'

const FOV = 26
const TAN = Math.tan(MathUtils.degToRad(FOV / 2))
const MAX_PIXEL_RATIO = 1.5
const STEP_SECONDS = 0.6  // the camera steps back for a wide sign while the arm is still coming up

// The outermost parts of a sign: fingertips (metres beyond the last finger joint), knuckles, wrists and elbows with their thickness.
const OUTLINE = [
  ...['thumb_03', 'index_03', 'middle_03', 'ring_03', 'pinky_03'].map(name => ({ name, beyond: 0.028, thick: 0.01 })),
  ...['index_01', 'pinky_01'].map(name => ({ name, beyond: 0, thick: 0.02 })),
  { name: 'hand', beyond: 0, thick: 0.03 },
  { name: 'forearm', beyond: 0, thick: 0.08 },
]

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
  private readonly frame = { center: new Vector3(), height: 1, waist: 0, width: 1, torso: 1, forward: new Vector3(0, 0, 1), right: new Vector3(-1, 0, 0) }
  private readonly mix: PoseMix<AnimationAction>
  /** The signs in the drawn pose and where each stops: its last pose, held until the change to the next one is over. */
  private readonly ends = new Map<AnimationAction, number>()
  /** A copy of the skeleton that is never drawn, to measure where the hands are at any moment of a clip. */
  private probe: { model: Object3D; mixer: AnimationMixer } | null = null
  private readonly wrists = new Map<string, Vector3[]>()
  private runner: SequenceRunner | null = null
  private options: AvatarPlayOptions | null = null
  private speed = 1
  private view: AvatarView = 'front'
  private zoom = 1
  private framing: AvatarFraming = 'figure'
  /** Learn: the sign the picture makes room for, and the camera's step to its new place. */
  private room: FigurePoint[] = []
  private step: { from: number; to: number; at: number } | null = null
  private readonly reaches = new Map<string, FigurePoint[]>()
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
    this.mix = new PoseMix(this.idle)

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
    const { segments, missing } = planSequence(labels, this.timing, this.handWay)
    this.options = options
    this.speed = options.speed
    this.runner = new SequenceRunner(segments, options.loop ?? false)
    if (this.framing === 'sign') this.makeRoom(segments.flatMap(s => this.reachOf(s.label)))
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

  /** 'sign' (Learn): the figure is as large as the box allows, and the camera steps back only for a sign that needs more room. */
  setFraming(framing: AvatarFraming) {
    this.framing = framing
    this.step = null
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
    this.step = null
    this.applyView()
    this.renderOnce()
  }

  dispose() {
    this.disposed = true
    this.reducedMotion.removeEventListener('change', this.wake)
    cancelAnimationFrame(this.raf)
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.model)
    this.probe?.mixer.stopAllAction()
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
    if (segment.wait > 0) action.startAt(this.mixer.time + segment.wait)
    action.play()
    this.ends.set(action, segment.to)
    this.mix.start(action, segment.fade, segment)
  }

  private rest(fade: number) {
    if (this.mix.target !== this.idle) this.mix.start(this.idle, fade)
  }

  /** A sign that still shows (AGAIN AGAIN, or the same sign chosen again) keeps its pose: the new one plays on a copy of the clip. */
  private actionFor(label: string) {
    const clip = this.asset.clips.get(label) as AnimationClip
    const action = this.mixer.clipAction(clip)
    if (!this.mix.shows(action)) return action
    if (!this.altClips.has(label)) this.altClips.set(label, clip.clone())
    return this.mixer.clipAction(this.altClips.get(label) as AnimationClip)
  }

  /** Moves the signs on by dt clip seconds and poses the model. */
  private pose(dt: number) {
    this.ends.forEach((end, action) => {
      if (action.paused || action.time + dt < end) return
      action.time = end
      action.paused = true
    })
    const shares = this.mix.update(dt)
    this.idle.setEffectiveWeight(shares.get(this.idle) ?? 0)
    this.ends.forEach((_, action) => {
      const share = shares.get(action)
      if (share !== undefined) action.setEffectiveWeight(share)
      else {
        action.stop()
        this.ends.delete(action)
      }
    })
    this.mixer.update(dt)
  }

  /** How far the farther hand has to go between two moments of the clips, in metres; the change between two signs takes longer for a long way. */
  private readonly handWay = (from: ClipMoment, to: ClipMoment) => {
    const start = this.wristsAt(from)
    const end = this.wristsAt(to)
    return Math.max(...start.map((wrist, i) => wrist.distanceTo(end[i])))
  }

  private wristsAt({ label, time }: ClipMoment) {
    const key = `${label} ${time}`
    let found = this.wrists.get(key)
    if (!found) {
      const probe = this.probeAt(label)
      probe.pose(time)
      found = ['hand.L', 'hand.R'].map(name => probe.bone(name)?.getWorldPosition(new Vector3()) ?? new Vector3())
      this.wrists.set(key, found)
    }
    return found
  }

  /** Where the hands and elbows go in a sign, ways in and out included. */
  private reachOf(label: string) {
    let found = this.reaches.get(label)
    if (!found) {
      found = []
      const { center, waist, forward, right } = this.frame
      const probe = this.probeAt(label)
      const parts = ['.L', '.R'].flatMap(side => OUTLINE.map(part => ({ ...part, bone: probe.bone(part.name + side) })))
      const p = new Vector3()
      for (let time = 0; time <= this.timing[label].duration; time += 1 / 15) {
        probe.pose(time)
        for (const { bone, beyond, thick } of parts) {
          if (!bone) continue
          p.set(0, beyond, 0).applyMatrix4(bone.matrixWorld).sub(center)
          const up = p.y + center.y - waist
          if (up > 0) found.push({ side: Math.abs(p.dot(right)) + thick, up: up + thick, ahead: p.dot(forward) })
        }
      }
      this.reaches.set(label, found)
    }
    return found
  }

  /** One clip on the copy of the skeleton that is only measured. */
  private probeAt(label: string) {
    if (!this.probe) {
      const copy = cloneSkinned(this.asset.scene)
      this.probe = { model: copy, mixer: new AnimationMixer(copy) }
    }
    const { model, mixer } = this.probe
    mixer.stopAllAction()
    const action = mixer.clipAction(this.asset.clips.get(label) as AnimationClip).play()
    return {
      // three.js drops the dot from bone names when it loads the file.
      bone: (name: string) => model.getObjectByName(name.replace('.', '')) ?? model.getObjectByName(name),
      pose: (time: number) => {
        action.time = time
        mixer.update(0)
        model.updateMatrixWorld(true)
      },
    }
  }

  /** The camera goes where all of the sign is in the picture; it takes a soft step, or jumps with reduced motion. */
  private makeRoom(room: FigurePoint[]) {
    const from = this.signDistance()
    this.step = null
    this.room = room
    const to = this.signDistance()
    if (Math.abs(to - from) < 0.002 || this.reducedMotion.matches) this.applyView()
    else this.step = { from, to, at: 0 }
  }

  private signDistance() {
    if (this.step) return this.step.from + (this.step.to - this.step.from) * easeStep(this.step.at / STEP_SECONDS)
    return distanceFor([...restingRoom(this.frame.torso), ...this.room], TAN, Math.max(this.camera.aspect, 0.01))
  }

  private readonly wake = () => {
    if (this.disposed || this.raf || !this.visible) return
    this.clock.start()
    this.raf = requestAnimationFrame(this.tick)
  }

  private readonly tick = (now: number) => {
    this.raf = 0
    if (this.disposed || !this.visible) return
    const resting = !this.runner && !this.step && !this.mix.changing && this.mix.target === this.idle
    if (resting && this.chest && !this.reducedMotion.matches && this.breath.wanted) {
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
    const seconds = Math.min(this.clock.getDelta(), 0.1)
    if (this.step) {
      this.step.at += seconds
      this.applyView()
      if (this.step.at >= STEP_SECONDS) this.step = null
    }
    const dt = seconds * this.speed
    if (this.runner) this.apply(this.runner.update(dt))
    this.pose(dt)
    this.renderer.render(this.scene, this.camera)
    const moving = this.runner !== null || this.mix.changing || this.step !== null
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
      this.frame.torso = torso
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
    const vertical = height / 2 / TAN
    const horizontal = width / 2 / TAN / Math.max(this.camera.aspect, 0.01)
    // Zoom trims head room only; the width (signs reach out) is never cut.
    const distance = this.framing === 'sign' ? this.signDistance() : Math.max(vertical / this.zoom, horizontal) * 1.05
    // Level camera whose bottom edge sits on the waist: a wide panel shows
    // more room above the head, never more below the waist.
    const target = new Vector3(center.x, waist + distance * TAN, center.z)
    const dir = this.view === 'side' ? right : forward
    this.camera.position.copy(target).addScaledVector(dir, distance)
    this.camera.lookAt(target)
    this.camera.updateProjectionMatrix()
  }
}
