import { diagnosticLines, type DiagnosticLine } from '../services/liveDiagnostics'
import { isConfirmingReason } from '../services/liveReading'
import { useCallback, useEffect, useRef, useState } from 'react'
import { LIVE_RECOGNITION_CAMERA_OPTIONS, useCameraFeed } from './useCameraFeed'
import { useLiveCameraSettings } from './useLiveCameraSettings'
import { MAX_DISTANCE_SHOULDER_WIDTH } from '../services/liveCameraSettings'

// Same UI refresh interval as the Recognition Lab camera (CAMERA_SNAPSHOT_INTERVAL_MS).
const STATUS_INTERVAL_MS = 125
// Plan F2: how long an interrupted run waits before each restart attempt (server or camera back).
export const RESUME_RETRY_MS = 2000
import { createDiagnosticSession, type LabTranscriptEntry } from '../services/landmarks/recognitionDiagnostics'
import { createDiagnosticPredictor } from '../services/ws/diagnosticPredictor'
import { getRecognitionConfirmation, LIVE_MOTION_PROFILE, LIVE_RECOGNITION_POLICY, LIVE_SINGLE_MODEL, liveModelFor } from '../services/landmarks/liveRecognitionPolicy'
import { jointV2SessionOptions } from '../services/landmarks/jointV2Gates'
import type { LandmarkFrameSample } from '../types/landmarks'
import { mirrorSample } from '../services/landmarks/mirrorSample'
import { nextTranscriptEvents, startCursor } from '../services/landmarks/transcriptDelivery'

// `replaces`: set when the entry is a composed sign (PARENTS) that replaces
// the already delivered entry with that requestId (FATHER).
export function useContinuousLiveRecognition(onAccepted: (entry: LabTranscriptEntry, replaces?: string) => void, {
  mode = 'signs',
  onWordBoundary,
  diagnostics = false,
}: { mode?: 'signs' | 'fingerspelling'; onWordBoundary?: () => void; diagnostics?: boolean } = {}) {
  const session = useRef<ReturnType<typeof createDiagnosticSession> | null>(null)
  // The latest recognition run, kept after it stops, for the Developer mode diagnostics export (plan E1).
  const lastSession = useRef<ReturnType<typeof createDiagnosticSession> | null>(null)
  const predictor = useRef<ReturnType<typeof createDiagnosticPredictor> | null>(null)
  const generation = useRef(0)
  const accepted = useRef(onAccepted)
  accepted.current = onAccepted
  const wordBoundary = useRef(onWordBoundary)
  wordBoundary.current = onWordBoundary
  const [running,setRunning] = useState(false)
  const [loading,setLoading] = useState(false)
  const [countdown,setCountdown] = useState<number|null>(null)
  const [countdownSeconds,setCountdownSeconds] = useState(0)
  const countdownTimer = useRef<ReturnType<typeof setInterval>|null>(null)
  const [status,setStatus] = useState('Ready')
  const [error,setError] = useState<string|null>(null)
  // Plan F2: a run that stopped by itself (server lost, camera lost) restarts by itself; only staff's Stop ends it.
  const resumeWanted = useRef(false)
  const [resuming,setResuming] = useState(false)
  const [retryTick,setRetryTick] = useState(0)
  // A gesture segment is open (a sign is being made); the sentence path waits for it before counting a pause.
  const [signing,setSigning] = useState(false)
  // The last decision is still confirming a sign ('confirming' in the diagnostics).
  const [confirming,setConfirming] = useState(false)
  // Developer mode diagnostic log: the recent decisions, only kept while the log is on.
  const [diagnosticLog,setDiagnosticLog] = useState<DiagnosticLine[]>([])
  const diagnosticsOn = useRef(diagnostics)
  diagnosticsOn.current = diagnostics
  const statusTimer = useRef<ReturnType<typeof setTimeout>|null>(null)
  const clearStatusTimer = useCallback(() => {
    if (statusTimer.current) clearTimeout(statusTimer.current)
    statusTimer.current = null
  }, [])
  const stop = useCallback(() => {
    generation.current++
    clearStatusTimer()
    if (countdownTimer.current) clearInterval(countdownTimer.current)
    countdownTimer.current=null; setCountdown(null)
    const current = session.current
    session.current = null
    current?.stop()
    if (current) feedRef.current?.stopPerformanceProfile()
    predictor.current?.close(); predictor.current = null
    setRunning(false); setLoading(false); setSigning(false); setConfirming(false); setStatus('Stopped')
  }, [clearStatusTimer])
  // A stop nobody asked for: keep the wish to run, so the run restarts once the cause is gone.
  const interrupt = useCallback((failure?: string|null) => {
    stop()
    if (failure !== undefined) setError(failure)
    if (resumeWanted.current) { setResuming(true); setRetryTick(n => n + 1) }
  }, [stop])
  // Staff's Stop (button, Escape, Space): no restart.
  const stopByUser = useCallback(() => {
    resumeWanted.current = false
    setResuming(false)
    stop()
  }, [stop])
  // Plan B6: set from the Live setting below; read per frame.
  const leftHanded = useRef(false)
  const onFrame = useCallback((sample:LandmarkFrameSample) => {
    if (!session.current?.active) return
    void session.current.observe(leftHanded.current ? mirrorSample(sample) : sample).catch(() => interrupt('Recognition interrupted. Start again.'))
  }, [interrupt])
  // Same camera pipeline as the Recognition Lab's defaults (detection size, pose striding, one-hand mode).
  // Live settings can change the hand model processor and the landmark mode (as in the Recognition Lab).
  const cameraSettings = useLiveCameraSettings()
  leftHanded.current = cameraSettings.leftHanded
  const feed = useCameraFeed({ ...LIVE_RECOGNITION_CAMERA_OPTIONS, handDelegate: cameraSettings.handDelegate,
    landmarkMode: cameraSettings.landmarkMode, mirrorHandSides: cameraSettings.mirror,
    minShoulderWidth: MAX_DISTANCE_SHOULDER_WIDTH[cameraSettings.maxDistance], onFrame })
  // stop() is declared before the feed; it reaches the feed through this ref.
  const feedRef = useRef(feed)
  feedRef.current = feed
  useEffect(() => {
    if (!feed.enabled) stopByUser()
    else if (feed.error || feed.modelError) interrupt()
  }, [feed.enabled,feed.error,feed.modelError,stopByUser,interrupt])
  useEffect(() => () => {
    generation.current++
    clearStatusTimer()
    if (countdownTimer.current) clearInterval(countdownTimer.current)
    const current=session.current; session.current=null; current?.stop()
    predictor.current?.close(); predictor.current=null
  }, [clearStatusTimer])
  const start = async ({ resume = false }: { resume?: boolean } = {}) => {
    if (predictor.current || !feed.cameraReady || !feed.poseDetected) return
    resumeWanted.current = true
    // Joint v3 profile: one model for signs, pronouns and letters, so there is no fingerspelling path.
    const alphabet = !LIVE_SINGLE_MODEL && mode === 'fingerspelling'
    const modelMode = liveModelFor(mode)
    const confirmation = getRecognitionConfirmation()
    const token=++generation.current, transport=createDiagnosticPredictor(modelMode, {
      // Plan F2: the server went away between two signs. Pause and reconnect now, not at the next sign (which would be lost).
      onLost: message => { if (token===generation.current) interrupt(message) },
    })
    // A restart keeps the last failure on screen until it works.
    predictor.current=transport; setLoading(true); if (!resume) setError(null); setStatus('Loading model…')
    try {
      await transport.connect()
      if (token!==generation.current) return
      const begin = () => {
      if (token!==generation.current) return
      setCountdown(null)
      let delivered=startCursor<LabTranscriptEntry>(), lastStatusAt=-Infinity
      const publishStatus=()=>{
        clearStatusTimer()
        if (token!==generation.current || session.current!==current) return
        lastStatusAt=Date.now()
        const state=current.state, tracking=state.tracking?.state
        setSigning(state.segmentationPhase==='recording')
        if (diagnosticsOn.current) setDiagnosticLog(diagnosticLines(state.rows ?? []))
        setConfirming(tracking!=='no-hands' && isConfirmingReason(state.rows?.[state.rows.length-1]?.reason))
        setStatus(tracking==='no-hands' ? 'IDLE' : tracking && tracking!=='visible' ? 'Tracking interrupted'
          : state.segmentationPhase==='observing' ? 'Observing' : state.status.replace(/_/g,' '))
      }
      const current=createDiagnosticSession({source:'camera',name:'Live conversation',...LIVE_RECOGNITION_POLICY,
        modelMode, ...confirmation,
        // Same camera session settings as the Recognition Lab.
        wallClockWindows: true, poseGuidedOcclusion: true,
        staticMotionCheck: !alphabet,
        motionProfile: LIVE_MOTION_PROFILE,
        // Letter holds stay one segment; J/Z only with their end handshape (fingerspelling.ts), as in the Lab.
        ...(alphabet ? { fingerspelling: true } : {}),
        // Joint v3: the Lab's joint options (motion checks, letter hold gate, POSS checks, raised-hand restart).
        ...(LIVE_SINGLE_MODEL ? jointV2SessionOptions(modelMode) : {}),
        onWordBoundary: alphabet ? () => {
          if (token === generation.current && session.current === current) wordBoundary.current?.()
        } : undefined,
        predict:request=>transport.predict(request),onChange:()=>{
          if (token!==generation.current || session.current!==current) return
          const state=current.state
          const next=nextTranscriptEvents(state.transcript, delivered)
          delivered=next.cursor
          for (const event of next.events) accepted.current(event.entry, event.replaces)
          // Status re-renders at most every 125 ms, as in the Lab; accepted signs above are delivered at once.
          const wait=STATUS_INTERVAL_MS-(Date.now()-lastStatusAt)
          if (wait<=0) publishStatus()
          else statusTimer.current??=setTimeout(publishStatus,wait)
          if (!current.active) { const failure=state.failure; const message=state.status; interrupt(failure ?? null); setStatus(message) }
        }})
      // Camera timing for this run, in the diagnostics export (plan C1/C2), as the Recognition Lab records it.
      feed.startPerformanceProfile()
      session.current=current; lastSession.current=current; setLoading(false); setRunning(true); setStatus('Observing')
      setResuming(false); setError(null)
      }
      let remaining=resume ? 0 : countdownSeconds
      if (remaining===0) { begin(); return }
      setLoading(false); setCountdown(remaining); setStatus('Starting…')
      countdownTimer.current=setInterval(()=>{
        if (token!==generation.current) return
        remaining--
        if (remaining>0) setCountdown(remaining)
        else {
          if (countdownTimer.current) clearInterval(countdownTimer.current)
          countdownTimer.current=null; begin()
        }
      },1000)
    } catch (cause) {
      if (token!==generation.current) return
      interrupt(String(cause))
    }
  }
  const startRef = useRef(start)
  startRef.current = start
  // Plan F2: while a run is waiting to resume, try again once the camera can see the signer.
  useEffect(() => {
    if (!resuming || predictor.current) return
    if (!feed.cameraReady || !feed.poseDetected || feed.error || feed.modelError) return
    const timer = setTimeout(() => { void startRef.current({ resume: true }) }, RESUME_RETRY_MS)
    return () => clearTimeout(timer)
  }, [resuming, retryTick, feed.cameraReady, feed.poseDetected, feed.error, feed.modelError])
  useEffect(() => {
    const key=(event:KeyboardEvent)=>{
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const target=event.target as HTMLElement|null
      if (target?.isContentEditable || target?.closest?.('input, textarea, select, [role="textbox"], [role="combobox"], [role="dialog"]')) return
      if (event.key==='Escape') { if(predictor.current || resumeWanted.current){event.preventDefault();stopByUser()} }
      else if(event.code==='Space' || event.key===' ') {
        if(target?.closest?.('button, a, [role="button"], [role="slider"]') && !target.closest('[data-sign-capture-control]')) return
        event.preventDefault()
        if(predictor.current || resumeWanted.current)stopByUser();else void start()
      }
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  }, [stopByUser,start])
  // The same JSON as the Recognition Lab's camera export (scripts/replayCameraDiagnostics.cjs replays it), or null.
  // With the camera timing of that run (cameraPerformance, as in the Lab export; read by scripts/reportCameraPerformance.cjs).
  const diagnosticsReport = useCallback(() => {
    const report = lastSession.current?.report()
    // leftHanded: the frames in this export were mirrored before recognition (plan B6).
    return report ? { ...report, leftHanded: leftHanded.current, cameraPerformance: JSON.parse(feedRef.current.getPerformanceReport()) } : null
  }, [])
  return {feed,running,loading,status,error,signing,confirming,diagnosticLog,diagnosticsReport,start:()=>start(),stop:stopByUser,resuming,countdown,countdownSeconds,
    setCountdownSeconds:(seconds:number)=>{if(!predictor.current && Number.isInteger(seconds) && seconds >= 0 && seconds <= 120)setCountdownSeconds(seconds)}}
}
