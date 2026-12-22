const {test}=require('node:test')
const assert=require('node:assert/strict')
const {hookHarness}=require('./helpers/hookHarness.cjs')
const load=require('../scripts/loadTypeScript.cjs'),path=require('node:path')

// Stand-in for the Recognition Lab's default camera options (the real module needs MediaPipe).
const LAB_CAMERA={landmarkMode:'both',trackLiveTiming:true,reviewHandTracking:true,detectionInputWidth:640,deferPose:true,adaptiveHandCapacity:true,handDelegate:'GPU'}
// profile 'legacy' (the default here): 100 Signs v1 + Alphabet v3 with the Signs / Fingerspelling buttons, as before
// 2026-12-14, so these tests keep proving the rollback works. 'joint-v3': the real policy (Live's only model).
function policyFor(profile, globals) {
  const real = load(path.resolve('src/services/landmarks/liveRecognitionPolicy.ts'), globals)
  if (profile === 'joint-v3') return real
  return { ...real, LIVE_SINGLE_MODEL: false,
    liveModelFor: mode => mode === 'fingerspelling' ? real.LIVE_FINGERSPELLING_MODEL : real.LIVE_CONVERSATION_MODEL }
}
function setup(mode = 'signs', globals = {}, profile = 'legacy', harnessGlobals = {}){
  const entries=[], sessions=[], transports=[], wordBoundaries=[]
  let feedOptions
  const profileCalls=[]
  const feed={enabled:true,cameraReady:true,poseDetected:true,error:null,modelError:null,profile:profileCalls,
    startPerformanceProfile:()=>profileCalls.push('start'),stopPerformanceProfile:()=>profileCalls.push('stop'),
    getPerformanceReport:()=>JSON.stringify({version:2,processedFps:20.4,battery:{atStart:null,atEnd:null},gpuRenderer:'test GPU'})}
  const h=hookHarness('src/hooks/useContinuousLiveRecognition.ts','useContinuousLiveRecognition',name=>{
    if(name.endsWith('/liveRecognitionPolicy'))return policyFor(profile, globals)
    if(name.endsWith('/liveDiagnostics'))return load(path.resolve('src/services/liveDiagnostics.ts'))
    if(name.endsWith('/liveReading'))return load(path.resolve('src/services/liveReading.ts'))
    if(name.endsWith('/jointV2Gates'))return load(path.resolve('src/services/landmarks/jointV2Gates.ts'))
    if(name.endsWith('/useCameraFeed'))return {LIVE_RECOGNITION_CAMERA_OPTIONS:LAB_CAMERA,useCameraFeed:options=>{feedOptions=options;return feed}}
    if(name.endsWith('/useLiveCameraSettings'))return {useLiveCameraSettings:()=>({handDelegate:'GPU',landmarkMode:'both',mirror:false,maxDistance:'normal'})}
    if(name.endsWith('/liveCameraSettings'))return load(path.resolve('src/services/liveCameraSettings.ts'))
    if(name.endsWith('/mirrorSample'))return load(path.resolve('src/services/landmarks/mirrorSample.ts'))
    if(name.endsWith('/diagnosticPredictor'))return {createDiagnosticPredictor:(modelMode,options)=>{
      let resolve,reject
      const transport={modelMode,lost:message=>options?.onLost?.(message),connect:()=>new Promise((done,fail)=>{resolve=done;reject=fail}),ready:()=>resolve({}),fail:message=>reject(Error(message)),predict:async()=>{},close(){this.closed=true}}
      transports.push(transport);return transport
    }}
    if(name.endsWith('/recognitionDiagnostics'))return {createDiagnosticSession:options=>{
      assert.equal(options.recognitionMode,'segmented');assert.equal(options.segmentAcceptance,'confirmation')
      const session={active:true,state:{transcript:[],status:'Observing',segmentationPhase:'recording'},
        options,notify:options.onChange,stop(){this.active=false;options.onChange()},observe:async()=>{}}
      sessions.push(session);return session
    }}
    if(name.endsWith('/transcriptDelivery'))return load(path.resolve('src/services/landmarks/transcriptDelivery.ts'))
    throw Error(name)
  },()=>[(entry,replaces)=>entries.push(replaces?{...entry,replaces}:entry), {mode,onWordBoundary:()=>wordBoundaries.push(entries.length)}],harnessGlobals)
  h.render();return {h,entries,sessions,transports,feed,feedOptions,wordBoundaries}
}
test('live camera uses the Recognition Lab camera options unchanged',()=>{
  const {h,feedOptions}=setup()
  // Display mirroring and the distance limit are Live settings on top of the Lab options (owner 2026-12-17).
  const {onFrame,mirrorHandSides,minShoulderWidth,...camera}=feedOptions
  assert.deepEqual(camera,LAB_CAMERA)
  assert.equal(mirrorHandSides,false)
  assert.equal(minShoulderWidth,.15)
  assert.equal(typeof onFrame,'function')
  h.unmount()
})
test('live recognition forwards only confirmed entries once and ignores callbacks after stop',async()=>{
  const {h,entries,sessions,transports}=setup()
  const start=h.render().start();transports[0].ready();await start
  assert.equal(h.render().countdown,null)
  assert.equal(h.render().countdownSeconds,0)
  assert.equal(h.render().running,true)
  const s=sessions[0]
  assert.equal(transports[0].modelMode,'lab-signs100-motion-e-v1')
  assert.equal(s.options.minimumConfidence,.9)
  assert.equal(s.options.settings.confirmationMs,50)
  assert.equal(s.options.onWordBoundary,undefined)
  s.notify();assert.equal(entries.length,0)
  s.state.transcript.push({requestId:'one',label:'YES',score:.99});s.notify();s.notify()
  assert.equal(entries.length,1)
  h.render().stop()
  s.state.transcript.push({requestId:'late',label:'NO',score:.99});s.notify()
  assert.equal(entries.length,1);assert.equal(transports[0].closed,true)
  h.unmount()
})

test('100 Signs v1 uses saved settings and sends confirmed signs to the conversation', async () => {
  const {h,entries,sessions,transports}=setup()
  const start=h.render().start();transports[0].ready();await start
  const s=sessions[0]
  assert.equal(transports[0].modelMode,'lab-signs100-motion-e-v1')
  assert.equal(s.options.modelMode,'lab-signs100-motion-e-v1')
  assert.equal(s.options.minimumConfidence,.9)
  assert.equal(s.options.settings.confirmationMs,50)
  assert.equal(s.options.settings.strideMs,150)
  assert.equal(s.options.settings.confirmationWindows,2)
  assert.equal(s.options.settings.confirmationHistory,4)
  assert.equal(s.options.waitForConfirmation,true)
  assert.equal(s.options.staticMotionCheck,true)
  assert.equal(s.options.motionProfile,'motion-e')
  assert.equal(s.options.wallClockWindows,true)
  assert.equal(s.options.poseGuidedOcclusion,true)
  assert.equal(s.options.onWordBoundary,undefined)
  s.state.transcript.push({requestId:'similar-one',label:'ONE',score:.92})
  s.notify();s.notify()
  assert.deepEqual(entries.map(entry=>entry.label),['ONE'])
  h.unmount()
})

test('fingerspelling uses saved timing and stops delivering letters and word boundaries when stopped',async()=>{
  const localStorage = { getItem: () => JSON.stringify({ minimumConfidence: 85, acceptanceMs: 100, version: 2 }) }
  const {h,entries,sessions,transports,wordBoundaries}=setup('fingerspelling',{localStorage})
  const start=h.render().start();transports[0].ready();await start
  const s=sessions[0]
  assert.equal(transports[0].modelMode,'lab-alphabet-motion-e-v3')
  assert.equal(s.options.modelMode,'lab-alphabet-motion-e-v3')
  assert.equal(s.options.fingerspelling,true)
  assert.equal(s.options.motionProfile,'motion-e')
  assert.equal(s.options.staticMotionCheck,false)
  assert.equal(s.options.minimumConfidence,.85)
  assert.equal(s.options.settings.confirmationMs,100)
  assert.equal(s.options.settings.confirmationWindows,2)
  for (const [i,label] of [...'MAYA'].entries()) {
    s.state.transcript.push({requestId:String(i),label,score:.99})
    s.notify()
  }
  s.options.onWordBoundary()
  assert.equal(entries.map(entry=>entry.label).join(''),'MAYA')
  assert.deepEqual(wordBoundaries,[4])
  h.render().stop()
  s.options.onWordBoundary()
  s.state.transcript.push({requestId:'late',label:'X',score:.99});s.notify()
  assert.equal(entries.length,4)
  assert.deepEqual(wordBoundaries,[4])
  h.unmount()
})

test('each new recognition run reads the latest saved settings', async () => {
  const stored = new Map()
  const localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) }
  const preferences = load(path.resolve('src/services/recognitionSettings.ts'), { localStorage })
  const {h,sessions,transports}=setup('signs',{localStorage})
  const first = h.render().start()
  preferences.updateRecognitionSettings({ minimumConfidence: 100, acceptanceMs: 1000 })
  transports[0].ready()
  await first
  assert.equal(sessions[0].options.minimumConfidence,.9)
  assert.equal(sessions[0].options.settings.confirmationMs,50)
  h.render().stop()
  const second = h.render().start()
  transports[1].ready()
  await second
  assert.equal(sessions[1].options.minimumConfidence,1)
  assert.equal(sessions[1].options.settings.confirmationMs,1000)
  assert.equal(sessions[1].options.settings.confirmationWindows,7)
  preferences.updateRecognitionSettings({ minimumConfidence: 50 })
  assert.equal(preferences.getRecognitionSettings().minimumConfidence,50)
  assert.equal(preferences.getRecognitionSettings().acceptanceMs,1000)
  h.unmount()
})
test('settings saved before the 90% / 50 ms defaults are dropped once, later ones are kept', () => {
  const stored = new Map([['signsync.recognitionSettings', JSON.stringify({ minimumConfidence: 75, acceptanceMs: 1 })]])
  const localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) }
  const preferences = load(path.resolve('src/services/recognitionSettings.ts'), { localStorage })
  assert.deepEqual({ ...preferences.getRecognitionSettings() }, { minimumConfidence: 90, acceptanceMs: 50 })
  preferences.updateRecognitionSettings({ acceptanceMs: 300 })
  assert.deepEqual({ ...preferences.getRecognitionSettings() }, { minimumConfidence: 90, acceptanceMs: 300 })
})
test('cancel during model loading cannot start a session later',async()=>{
  const {h,sessions,transports}=setup()
  const start=h.render().start();h.render().stop();transports[0].ready();await start
  assert.equal(sessions.length,0);assert.equal(h.render().running,false)
  h.unmount()
})
test('camera shutdown closes recognition and unmount ignores late results',async()=>{
  const {h,entries,sessions,transports,feed}=setup()
  const start=h.render().start();transports[0].ready();await start
  for(let i=0;i<3;i++)h.tickIntervals()
  feed.enabled=false;h.render()
  assert.equal(transports[0].closed,true);assert.equal(h.render().running,false)
  h.unmount();sessions[0].state.transcript.push({requestId:'late'});sessions[0].notify()
  assert.equal(entries.length,0)
})

test('Space starts the selected delay, Escape cancels, and typing or repeated keys do not start recognition',async()=>{
  const {h,sessions,transports}=setup()
  const space={key:' ',code:'Space',preventDefault(){}}
  h.dispatchKey({...space,repeat:true});assert.equal(transports.length,0)
  h.dispatchKey({...space,target:{closest:()=>true}});assert.equal(transports.length,0)
  h.render().setCountdownSeconds(1);h.render()
  h.dispatchKey(space);transports[0].ready();await new Promise(done=>setImmediate(done))
  assert.equal(h.render().countdown,1)
  h.dispatchKey({key:'Escape',preventDefault(){}});h.tickIntervals()
  assert.equal(h.render().countdown,null);assert.equal(sessions.length,0)
  h.dispatchKey(space);transports[1].ready();await new Promise(done=>setImmediate(done));h.tickIntervals()
  assert.equal(h.render().running,true)
  h.dispatchKey(space);assert.equal(h.render().running,false)
  h.unmount()
})

test('a composed sign that replaces the last entry reaches Live as a replacement (FATHER + MOTHER = PARENTS)',async()=>{
  const {h,entries,sessions,transports}=setup()
  const start=h.render().start();transports[0].ready();await start
  const s=sessions[0]
  s.state.transcript.push({requestId:'f',label:'FATHER',score:.9});s.notify()
  // appendComposed replaces the entry in place: the transcript length does not change.
  s.state.transcript[0]={requestId:'m',label:'PARENTS',score:.9,composedFrom:[{requestId:'f',label:'FATHER'},{requestId:'m',label:'MOTHER'}]};s.notify();s.notify()
  assert.deepEqual(entries.map(e=>[e.label,e.replaces??null]),[['FATHER',null],['PARENTS','f']])
  s.state.transcript.push({requestId:'y',label:'YES',score:.9});s.notify()
  assert.deepEqual(entries.map(e=>e.label),['FATHER','PARENTS','YES'])
  h.unmount()
})

test('Live runs joint v3 All only: one model, the Lab joint options, no fingerspelling path', async () => {
  const policy = load(path.resolve('src/services/landmarks/liveRecognitionPolicy.ts'))
  assert.equal(policy.LIVE_MODEL_PROFILE, 'joint-v3')
  assert.equal(policy.LIVE_SINGLE_MODEL, true)
  for (const mode of ['signs', 'fingerspelling']) {
    assert.equal(policy.liveModelFor(mode), 'lab-joint-v3-all')
    assert.equal(policy.liveLabelFor(mode), 'Joint v3')
    const {h,sessions,transports}=setup(mode, {}, 'joint-v3')
    const start=h.render().start();transports[0].ready();await start
    assert.equal(transports[0].modelMode,'lab-joint-v3-all')
    const o=sessions[0].options
    assert.equal(o.staticMotionCheck,true); assert.equal(o.motionProfile,'motion-e')
    assert.equal(o.letterHoldGate,true); assert.equal(o.poss1Check,true); assert.equal(o.poss3Check,false)
    assert.equal(o.fingerspelling,undefined); assert.equal(o.onWordBoundary,undefined)
    h.unmount()
  }
})

test('Live records camera timing for each run and exports it with the diagnostics (plan C1)',async()=>{
  const {h,sessions,transports,feed}=setup()
  assert.equal(h.render().diagnosticsReport(),null)
  const start=h.render().start();transports[0].ready();await start
  assert.deepEqual(feed.profile,['start'])
  sessions[0].report=()=>({format:'signsync-continuous-diagnostics',frames:[]})
  h.render().stop()
  assert.deepEqual(feed.profile,['start','stop'])
  const report=h.render().diagnosticsReport()
  assert.equal(report.format,'signsync-continuous-diagnostics')
  assert.equal(report.cameraPerformance.processedFps,20.4)
  assert.equal(report.cameraPerformance.gpuRenderer,'test GPU')
  h.unmount()
})

// Plan F2: timers that only run when the test says so (clearTimeout works, unlike the harness default).
function manualTimers(){
  const pending=new Map();let id=0
  return {globals:{setTimeout:fn=>{pending.set(++id,fn);return id},clearTimeout:i=>pending.delete(i)},
    run(){const fns=[...pending.values()];pending.clear();for(const fn of fns)fn()},get size(){return pending.size}}
}
test('a run stopped by a lost server restarts by itself, without the countdown, until staff press Stop (plan F2)',async()=>{
  const timers=manualTimers()
  const {h,sessions,transports}=setup('signs',{},'legacy',timers.globals)
  const start=h.render().start();transports[0].ready();await start
  h.render().setCountdownSeconds(3)
  // The server goes away mid-run.
  Object.assign(sessions[0].state,{failure:'WebSocket closed'});sessions[0].active=false;sessions[0].notify()
  let live=h.render()
  assert.equal(live.running,false)
  assert.equal(live.resuming,true)
  assert.equal(live.error,'WebSocket closed')
  // Still down: the retry fails and the run keeps waiting; the reason stays on screen while it retries.
  timers.run();h.render()
  assert.equal(transports.length,2)
  assert.equal(h.render().error,'WebSocket closed')
  transports[1].fail('Could not reach the server');await new Promise(r=>setImmediate(r))
  live=h.render()
  assert.equal(live.resuming,true)
  assert.match(live.error,/Could not reach the server/)
  // Back up: the next try works at once (no countdown) and clears the notice.
  timers.run();h.render()
  assert.equal(transports.length,3)
  transports[2].ready();await new Promise(r=>setImmediate(r))
  live=h.render()
  assert.equal(live.running,true)
  assert.equal(live.countdown,null)
  assert.equal(live.resuming,false)
  assert.equal(live.error,null)
  // Lost again, then staff press Stop: no more restarts.
  Object.assign(sessions[1].state,{failure:'WebSocket closed'});sessions[1].active=false;sessions[1].notify()
  assert.equal(h.render().resuming,true)
  h.render().stop()
  assert.equal(h.render().resuming,false)
  timers.run();h.render()
  assert.equal(transports.length,3,'a stopped run never restarts')
  h.unmount()
})
test('a server lost between two signs is noticed at once, not at the next sign (plan F2)',async()=>{
  const timers=manualTimers()
  const {h,transports}=setup('signs',{},'legacy',timers.globals)
  const start=h.render().start();transports[0].ready();await start
  transports[0].lost('Candidate disconnected. Start a new run.')
  let live=h.render()
  assert.equal(live.resuming,true)
  assert.match(live.error,/disconnected/)
  timers.run();h.render();transports[1].ready();await new Promise(r=>setImmediate(r))
  live=h.render()
  assert.equal(live.running,true)
  // A connection that staff already stopped says nothing.
  h.render().stop();transports[1].lost('Candidate disconnected.')
  assert.equal(h.render().resuming,false)
  h.unmount()
})
test('a lost camera pauses recognition, which restarts once the camera sees the signer again (plan F2)',async()=>{
  const timers=manualTimers()
  const {h,feed,transports}=setup('signs',{},'legacy',timers.globals)
  const start=h.render().start();transports[0].ready();await start
  Object.assign(feed,{error:'The camera was disconnected. Plug it back in; it reconnects by itself.',cameraReady:false,poseDetected:false})
  let live=h.render()
  assert.equal(live.running,false)
  assert.equal(live.resuming,true)
  timers.run();h.render()
  assert.equal(transports.length,1,'no restart while the camera is gone')
  Object.assign(feed,{error:null,cameraReady:true,poseDetected:true})
  h.render();timers.run();h.render()
  assert.equal(transports.length,2)
  transports[1].ready();await new Promise(r=>setImmediate(r))
  assert.equal(h.render().running,true)
  // Turning the camera off is staff's choice: recognition then stays off.
  Object.assign(feed,{error:'gone',cameraReady:false})
  h.render()
  feed.enabled=false
  live=h.render()
  assert.equal(live.resuming,false)
  h.unmount()
})
