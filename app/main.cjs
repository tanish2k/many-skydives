'use strict'
const {app,BrowserWindow,Menu,session,ipcMain,screen}=require('electron')
const {join}=require('node:path')
const fs=require('node:fs')
const {performance}=require('node:perf_hooks')
const {Pointer,Meter}=require('./pointer.cjs')
const {DRAG,isDrag,DragCheck}=require('./drag-check.cjs')
const {resolve,stageDrag}=require('./pairing.cjs')
const {command,focusChannel}=require('./contact.cjs')
const {Shift,shiftCommand,selectInstrument,focusState,buttonHit,validRect,routeShift,stats,observed,protects,LIMIT}=require('./shift.cjs')
const {PlayKeys,command:playCommand}=require('./play-keys.cjs')
const owners=require('./owners.cjs')
const {HOME,sandbox,instrument}=require('./policy.cjs')
const {Tabs}=require('./tabs.cjs')
const websiteData=require('./website-data.cjs')
const {TOP,DEMO_TOP,MAX_TABS,validTargets,tabHit,tabShortcut}=require('./tab-actions.cjs')
const {LAB,START,isLab,isStart,allowed,fresh:textState,routeText,interval}=require('./typing.cjs')
const lab=require('./typing-lab.cjs')
lab.register(require('electron').protocol)

module.exports={start}
function start(native){
const store=join(app.getPath('appData'),'Many Skydives')
process.umask(0o077)
fs.mkdirSync(store,{recursive:true,mode:0o700})
app.setPath('userData',store)
websiteData.configure(app,store)
const profiles=new Set()
const run=Date.now()
function log(name,fields={}){
  // Counts and timings only. No website addresses, content, typed text or audio.
  try{fs.appendFileSync(join(store,'session-'+run+'.jsonl'),JSON.stringify({ms:Date.now()-run,name,...fields})+'\n',{mode:0o600})}catch{}
}
const safeError=(name,e)=>log(name,{code:String(e?.code||e?.name||'error').slice(0,50)})
let lanes=[],meter=new Meter(),reversed=false,stopped=false,activeProfiles=[0,0],lookup=false,lookupKey='',hasPair=false
let lastSummary='',lastLook=0
let awaiting=true,coverage=[0,0],nextProbe=0,returnDrags=true,independent=true
let demo=true,requestedDemo=true,protectDrags=true
const seconds=n=>(n/1000).toFixed(1)+' s'
const pageStats=()=>({held:false,presses:0,moves:0,ups:0,captures:0,cancels:0,blurs:0,lost:0,hidden:0,surface:'',type:''})
const inputStats=()=>({here:0,other:0,outside:0,drag:0,move:0,projected:0,blockedMotion:0,blockedButtons:0})
const letters=['A','B']
const alive=l=>l&&!l.win.isDestroyed()&&l.page&&!l.page.isDestroyed()
const keyReady=l=>alive(l)&&!stopped&&l.pointer.ready&&!l.loading&&!l.fault&&
    instrument(l.page.getURL())&&l.page.debugger.isAttached()&&l.win.isVisible()&&!l.win.isMinimized()
const busy=l=>l.pointer.held||l.shift.held||l.keys.dom||l.play.held
const playing=l=>independent&&!awaiting&&l.selected&&!l.refused&&!!l.pointer.pid
function scope(l){
 const ready=independent&&keyReady(l)
 const play=ready&&playing(l)
 // Address-bar focus in the other window never vetoes this source.
 const editing=l.editing&&!play
 const type=!stopped&&l.text.enabled
 const flag=Number(ready)*2+Number(editing)+Number(play)*4+Number(type)*8
 if(flag===l.scope)return
 l.scope=flag
 native.scope(l.id,Number(ready),Number(editing),Number(play),Number(type))
}
function sendText(l,sample,age){
 const t=l.text
 if(sample[7]===53&&sample[1]===l.pointer.pid){stopAll('escape');return}
 const job=routeText(l,sample,!awaiting,age,Date.now()-run)
 const check=isLab(l.page.getURL(),l.id)
 if(check)log('typing-input',{id:letters[l.id],pid:sample[1],receiver:letters[sample[10]]||'unknown',
    accepted:!!job,focus:focusState(l),mode:job?.kind||'blocked'})
 if(!job){
   if(t.enabled)note(l,!t.selected?'Click a field in '+letters[l.id]+' first.':
     (sample[6]&4&&sample[7]===9)?'Paste blocked. Use keys.':'Key blocked. Try plain text.',2600,true)
   return
 }
 // One pass through Chromium's command channel in the original order,
 // including Tab and any earlier pointer press. No paste or OS focus change.
 if([36,76,49].includes(sample[7]))l.tab.grant.arm(performance.now())
 for(const [method,params] of job.calls){
   l.page.debugger.sendCommand(method,params).catch(()=>{
     if(t!==l.text||!alive(l))return
     t.failures++;t.selected=false
     note(l,'Click the field again.',3200,true)
   })
 }
}
function selectPage(l){
 selectInstrument(l);scope(l)
 l.keys.selectedCount++
 log('scene-target',{id:letters[l.id],focus:focusState(l),documentFocus:l.keys.documentFocus})
}
function sendPlay(l,token,down,repeat){
 if(!alive(l)||!instrument(l.page.getURL())||!l.page.debugger.isAttached()||
    (down&&(!keyReady(l)||!playing(l))))return
 const generation=l.generation
 l.page.debugger.sendCommand(...playCommand(token,down,l.shift.held,repeat)).catch(e=>{
   if(!alive(l)||generation!==l.generation)return
   safeError('play-command',e)
   if(down)l.play.stop()
   note(l,'Play input unavailable. Release the keys and try again.')
 })
}
function sendShift(l,down,right,source){
 if(!alive(l)||!instrument(l.page.getURL())||!l.page.debugger.isAttached()||(down&&!keyReady(l)))return
 const generation=l.generation,s=l.keys
 if(down){s.sent++;s.source=source}
 else s.released++
 log('shift-send',{id:letters[l.id],down,source,focus:focusState(l)})
 l.page.debugger.sendCommand(...shiftCommand(down,right)).catch(e=>{
   if(!alive(l)||generation!==l.generation)return
   safeError('shift-delivery',e)
   if(down)l.shift.stop('failed')
   note(l,'Shift delivery failed. Release and try the open scene again.')
 })
}
function stopShift(l,reason){
 if(l.shift.held)l.shift.stop(reason)
 else if(l.keys.dom&&!l.cleaning){
   // A normal focused key may lose its up when focus moves between views.
   // Release only the Shift side the instrument actually saw.
   l.cleaning=true
   sendShift(l,false,l.right,reason)
 }
}
function stopLane(l,reason){
 l.text.selected=false
 l.pointer.stop(reason);l.play.stop();stopShift(l,reason)
}
function bind(){
  const p=reversed?[activeProfiles[1],activeProfiles[0]]:activeProfiles
  // Clear affected holds before accepting any input from a new process.
  for(const l of lanes)if(alive(l)){
    if(l.pointer.pid!==p[l.id]){
      l.text.selected=false
      l.play.stop();stopShift(l,'source changed');l.refused=false;l.selected=false
    }
    l.pointer.bind(p[l.id])
    l.pointer.standBy()
  }
  native.pair(p[0],p[1])
  hasPair=p.every(n=>n>0)
  for(const l of lanes)if(alive(l))scope(l)
}
async function look(force=false){
  if(lookup||stopped)return
  lookup=true
  try{
    const pids=await owners.ids()
    const key=pids.join(',')
    if(force||key!==lookupKey||(!hasPair&&pids.length>=2)||performance.now()-lastLook>26000){
      const candidates=await owners.mapped(pids)
      const fresh=candidates.every(p=>p>1)?candidates:[0,0]
      if(stopped)return
      lastLook=performance.now()
      if(activeProfiles.join(',')!==fresh.join(',')||force){
        if(activeProfiles.join(',')!==fresh.join(',')){
          awaiting=true;reversed=false
        }
        activeProfiles=fresh;bind()
        log('profiles',{original:fresh[0],second:fresh[1],reversed})
      }
      lookupKey=fresh.every((p,i)=>p||i>=pids.length)?key:''
    }
  }catch(e){
    lookupKey='';awaiting=true;reversed=false;activeProfiles=[0,0];bind()
    safeError('profile-check',e)
  }
  finally{lookup=false}
}
const instrumentPair=()=>lanes.length===2&&lanes.every(l=>alive(l)&&instrument(l.page.getURL()))
const traces=new DragCheck()
const pad=l=>alive(l)&&isDrag(l.page.getURL(),l.id)
const pads=()=>lanes.length===2&&lanes.every(l=>pad(l)&&l.pointer.ready)
function updateMeter(){
 if(lanes.length!==2)return
 const accepted=instrumentPair()?lanes.map(l=>l.web.held&&l.web.type==='touch'&&l.web.surface==='Stage'):null
 meter.update(lanes.map(l=>l.pointer),lanes.map(l=>alive(l)&&l.audio),performance.now(),accepted)
}
function note(l,s,ms=4500,important=false){
 l.notice=s
 l.important=important
 const n=++l.note
 setTimeout(()=>{if(l.note===n)l.notice=''},ms).unref()
}
function paint(l){
 const p=l.pointer,q=p.point
 if(!alive(l))return
 native.paint(l.id,q?.x??0,q?.y??0,Number(!!(q&&p.pid&&p.ready&&!p.paused)),Number(p.held))
}
function change(l,name,p){
 if(!alive(l))return
 paint(l)
 if(['down','up','source','cleared'].includes(name)){
   if(name==='up'&&pad(l))traces.stop(l.id,p.count.reason)
   if(name==='source'||name==='cleared')traces.reset()
   if(name==='down'){l.downMoves=p.count.moves;l.nextMotion=0}
   updateMeter()
   log(name,{id:letters[l.id],pid:p.pid,moves:p.count.moves,projected:p.count.projected,holdMs:Math.round(p.count.lastMs),reason:p.count.reason})
 }else if(name==='drag'&&performance.now()>=l.nextMotion&&l.touch&&instrument(l.page.getURL())){
   l.nextMotion=performance.now()+400
   log('motion',{id:letters[l.id],moves:p.count.moves,projected:p.count.projected,received:l.web.moves})
 }
}
function failure(l,reason){
 if(!alive(l)||l.fault)return
 l.fault=reason
 l.pointer.ready=false
 stopLane(l,'connection lost');scope(l)
 paint(l)
 log('input-fault',{side:l.id,reason})
}
function route(l,event){
 if(!alive(l)||!l.page.debugger.isAttached())return
 const generation=l.generation
 if(event.type==='mousePressed')l.tab.grant.arm(performance.now())
 if(event.type==='mousePressed'&&l.text.enabled){
   l.text.selected=event.button==='left'&&!awaiting&&allowed(l.page.getURL(),l.id)
   l.notice=''
 }
 if(event.type==='mousePressed'&&event.button==='left'&&keyReady(l))selectPage(l)
 if(playing(l)&&instrument(l.page.getURL()))event.modifiers=(event.modifiers&~8)|(l.shift.held?8:0)
 // Local Chromium target only. No debug server or arbitrary commands.
 const [method,params]=command(l.id,event,l.touch)
 if(pad(l)&&pads())traces.send(l.id,event)
 l.tab.guard.dispatch(l.page,method,params).then(()=>{
   if(generation===l.generation)l.ok++
 }).catch(e=>{
   if(!alive(l)||!l.pointer.ready||generation!==l.generation)return
   safeError('input',e);failure(l,'Reload to reconnect')
 })
}
async function link(l){
 if(!alive(l))return
 const generation=++l.generation
 try{
  l.touch=instrument(l.page.getURL())||(l.forceTouch&&!pad(l))
  l.pointer.strictDrag=protectDrags&&!l.touch
  await focusChannel(l.page,l.touch)
  if(!alive(l)||generation!==l.generation)return
  l.focus=true;l.fault='';l.pointer.ready=true;l.pointer.standBy();scope(l)
  if(instrument(l.page.getURL()))l.page.send('check-document-focus')
  paint(l)
  log('page-ready',{side:l.id,instrument:instrument(l.page.getURL())})
 }catch(e){if(generation===l.generation){safeError('focus',e);failure(l,'Focus unavailable. Reload.')}}
}
function stopAll(reason){
 for(const l of lanes)if(alive(l))stopLane(l,reason)
 updateMeter()
}
function reset(){
 if(lanes.some(busy))return
 for(const l of lanes)if(alive(l)){
   if(!l.text.enabled||!isLab(l.page.getURL(),l.id))l.text={...textState(),enabled:l.text.enabled,selected:l.text.selected}
   l.keys={...stats(),documentFocus:l.keys.documentFocus};l.lastShift=0
   l.web=pageStats();l.pointer.reset();l.ok=0;l.missed=0;l.orphans=0;l.notice='';l.inputs=inputStats()
 }
 meter.reset();traces.reset();log('reset')
}
function summary(now){
 if(lanes.length!==2||lanes.some(l=>!l.tab))return
 const testPair=lanes.length===2&&lanes.every(l=>alive(l)&&isLab(l.page.getURL(),l.id))
 const data={run,appPid:process.pid,version:app.getVersion(),demo,independent,reversed,paired:hasPair,awaiting,coverage,
   testPair,dragCheck:pads()?lanes.map(l=>traces.view(l.id)):undefined,
   editSpanOverlapMs:testPair?interval(lanes[0].text,lanes[1].text):0,...meter.data(),lanes:lanes.map(l=>{
   const p=l.pointer
   return {window:letters[l.id],open:alive(l),pid:p.pid||0,ready:p.ready,focus:l.focus,site:alive(l)&&instrument(l.page.getURL()),
       tabs:l.tabs.items.length,activeTab:l.tabs.index()+1,
       width:p.width,height:p.height,held:p.held,holdMs:Math.round(p.held?now-p.started:p.count.lastMs),
       keys:{...l.keys,held:l.shift.held,focus:focusState(l),playing:playing(l),playHeld:l.play.held,buttonReady:!!l.shiftRect},
       typing:isLab(alive(l)?l.page.getURL():'',l.id)?{...l.text,lab:true}:{enabled:l.text.enabled,selected:l.text.selected,lab:false},
       audio:l.audio,activated:l.activated,commands:l.ok,
       fault:l.fault,web:l.web,counts:p.count,missed:l.missed,orphans:l.orphans,inputs:l.inputs,touch:l.touch}
 })}
 const body=JSON.stringify(data)
 if(body===lastSummary)return
 lastSummary=body
 try{
    const file=join(store,'latest.json')
    fs.writeFileSync(file+'.new',body+'\n',{mode:0o600})
    fs.renameSync(file+'.new',file)
 }catch{}
}
function show(l,now){
 if(!alive(l))return
 const p=l.pointer
 const site=instrument(l.page.getURL())
 const needsTap=site&&!l.activated&&p.ready
 const missing=p.held&&site&&p.button==='left'&&(!l.web.held||l.web.type!=='touch')&&now-p.started>300
 const profile=(l.id===1)!==reversed?'Skydive 2':'Original'
 const source=awaiting&&hasPair?'First press pairs '+letters[l.id]:profile+'  ·  '+(p.pid?'PID '+p.pid:'offline')
 const phase=l.fault||(l.loading?'Loading…':l.page.getURL()==='about:blank'?'Waiting for link…':!p.pid?'Waiting':!p.ready?'Connecting…':
  missing?'Page lost press':p.held?'Held '+seconds(now-p.started)+(l.web.held?' · '+l.web.surface:'')+(p.width>=920?' · '+(p.count.moves-l.downMoves)+' moves':''):
  p.count.reason==='idle'?'Idle release':!(coverage[l.id]&1)&&nextProbe>0?'Check visibility':needsTap?'Tap scene once':p.count.downs?'Released':'Ready')
 const feedback=site&&!l.fault&&!l.loading&&!p.held&&l.lastShift>now&&!l.keys.dom
 const result=feedback?'Shift '+seconds(l.keys.lastMs)+(l.keys.peak===null?'':' · '+l.keys.peak+'%'):''
 const state={source,phase:result||phase,url:l.tabs.url(),demo,
  notice:demo?(l.important&&l.notice||l.fault||''):l.notice,audio:l.audio,playing:site&&playing(l),
  tabs:l.tabs.model(),current:l.tab.id,start:isStart(l.page.getURL(),l.id),continuous:l.tabs.continuous,limit:MAX_TABS,
  canType:p.ready&&!site&&allowed(l.page.getURL(),l.id),typing:l.text.enabled,typingHere:l.text.selected,
  lab:isLab(l.page.getURL(),l.id),strokes:l.text.strokes,
  shift:site&&p.ready,pressed:l.shift.held,confirmed:l.keys.dom,peak:l.keys.dom?l.keys.peak:null,
  instrumentPair:instrumentPair(),caution:missing||needsTap||!!l.fault,
  back:l.page.navigationHistory.canGoBack(),forward:l.page.navigationHistory.canGoForward(),
  active:lanes.some(busy),...meter.data()}
 const data=JSON.stringify(state)
 if(data!==l.display&&l.barReady){
    l.display=data
    l.win.webContents.send('display',state)
 }
}
function make(id,rect){
 const win=new BrowserWindow({...rect,show:false,minWidth:538,minHeight:450,fullscreenable:false,
    titleBarStyle:'hidden',trafficLightPosition:{x:12,y:11},
    title:'Direct Browser '+letters[id],backgroundColor:'#f5f7f9',webPreferences:{
      preload:join(__dirname,'bar.cjs'),sandbox:true,nodeIntegration:false,contextIsolation:true,webSecurity:true,
      spellcheck:false,devTools:false,backgroundThrottling:false,partition:'direct-chrome-'+id
    }})
 win.setWindowButtonVisibility(!demo)
 const ses=websiteData.profile(session,id)
 profiles.add(ses)
 sandbox(ses)
 lab.serve(ses,id)
 const l={id,win,focus:false,display:'',notice:'',note:0,ok:0,fit,
           get top(){return demo?DEMO_TOP:TOP},
           barReady:false,web:pageStats(),audio:false,generation:0,missed:0,orphans:0,
           touch:false,forceTouch:false,inputs:inputStats(),keys:stats(),scope:-1,targets:[],
           editing:false,refused:false,cleaning:false,right:false,shiftRect:null,selected:false,lastShift:0,
           get tab(){return this.tabs.current},
           get page(){return this.tab?.page},
           get loading(){return this.tab.loading},
           get activated(){return this.tab.activated},set activated(v){this.tab.activated=v},
           get fault(){return this.tab.fault},set fault(v){this.tab.fault=v},
           get text(){return this.tab.text},set text(v){this.tab.text=v}}
 l.shift=new Shift((down,right,source)=>sendShift(l,down,right,source))
 l.play=new PlayKeys((token,down,repeat)=>sendPlay(l,token,down,repeat))
 l.pointer=new Pointer(id,event=>route(l,event),(mode,p)=>change(l,mode,p))
 lanes[id]=l
 function fit(){
   if(!alive(l))return
   const [width,height]=win.getContentSize()
   const h=Math.max(1,height-l.top)
   l.tab.view.setBounds({x:0,y:l.top,width,height:h})
   if(l.pointer.width!==width||l.pointer.height!==h){l.play.stop();stopShift(l,'resized')}
   l.pointer.resize(width,h)
   paint(l)
 }
 function resetPage(){
   traces.reset();l.lastPad=''
   l.pointer.ready=false;l.generation++
   l.keys=stats();l.refused=false;l.cleaning=false;l.selected=false;l.lastShift=0
   l.focus=false;l.audio=false;l.web=pageStats();l.notice=''
   scope(l);paint(l);updateMeter()
 }
 function beforeInput(e,input,wc){
   if(wc===l.page&&l.play.protects(input)&&instrument(wc.getURL())){e.preventDefault();return}
   if(wc===l.page&&protects(l.shift,input)&&instrument(wc.getURL())){
     e.preventDefault();l.keys.protected++
     log('shift-protected',{id:letters[id]});return
   }
   if(wc===win.webContents&&input.type==='keyDown'&&!input.isAutoRepeat&&
      (input.code==='ShiftLeft'||input.code==='ShiftRight')&&instrument(l.page.getURL())){
     l.keys.toolbar++;log('toolbar-shift',{id:letters[id]})
   }
   if(input.type==='keyDown'&&input.key==='Escape'){
     stopAll('escape')
     if(lanes.some(l=>l.web.held))e.preventDefault()
   }
 }
 function ready(t){
   if(!t.loading&&!t.fault&&t.page.getURL()&&t.page.getURL()!=='about:blank')link(l)
 }
 l.tabs=new Tabs(id,win,ses,{
   blockMouse(t,m){
     if(!t.guard.blocks(m,l.pointer.held&&l.pointer.strictDrag))return false
     if(pad(l))traces.blocked(l.id)
     l.inputs[m.type==='mouseDown'||m.type==='mouseUp'?'blockedButtons':'blockedMotion']++
     return true
   },
   stop:reason=>stopLane(l,reason),reset:resetPage,
   note:(s,ms)=>note(l,s,ms,true),failure:why=>failure(l,why),input:beforeInput,
   focus(){if(win.isFocused()&&alive(l))l.page.focus()},
   leave(t){
     stopLane(l,'tab changed')
     t.point=l.pointer.point
     l.pointer.ready=false;l.generation++
   },
   enter(t){
     l.pointer.point=t.point;l.notice='';l.editing=false;l.targets=[]
     resetPage();fit();ready(t)
   },
   ready,
   changed(){l.targets=[];show(l,performance.now())},
   inPage(){l.play.stop();stopShift(l,'navigation');l.selected=false;scope(l)}
 })
 l.tabs.open(LAB[id])
 native.attach(id,win.getNativeWindowHandle(),l.top)
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 win.webContents.on('will-navigate',e=>e.preventDefault())
 win.webContents.on('will-attach-webview',e=>e.preventDefault())
 win.webContents.on('did-finish-load',()=>{l.barReady=true;l.display='';show(l,performance.now())})
 win.on('page-title-updated',e=>e.preventDefault())
 win.on('resize',fit)
 win.on('move',()=>stopLane(l,'window moved'))
 win.on('minimize',()=>{stopLane(l,'minimized');scope(l)})
 win.on('hide',()=>{stopLane(l,'hidden');scope(l)})
 win.on('focus',()=>{log('window-focus',{id:letters[id]});look()})
 win.on('close',()=>{stopLane(l,'closed');l.pointer.ready=false;l.audio=false;l.focus=false;scope(l)})
 win.on('closed',()=>{
    const item=Menu.getApplicationMenu()?.getMenuItemById('type-tabs-'+id)
    if(item)item.checked=false
    l.tabs.dispose()
    updateMeter();summary(performance.now())
 })
 win.webContents.on('before-input-event',(e,input)=>beforeInput(e,input,win.webContents))
 win.loadFile(join(__dirname,'bar.html'),{query:{id:String(id)}}).catch(e=>safeError('toolbar',e))
 win.show()
 return l
}
function layout(){
 const {x,y,width:w,height:h}=screen.getPrimaryDisplay().workArea
 const gap=10
 const width=Math.min(1100,Math.max(538,Math.floor((w-3*gap)/2)))
 const height=Math.min(890,Math.max(450,h-(h>820?135:60)))
 const left=Math.max(gap,Math.floor((w-width*2-gap)/2))
 return [0,1].map(i=>({x:x+left+i*(width+gap),y:y+Math.max(gap,Math.floor((h-height)*.4)),width,height}))
}
function arrange(){
 const rect=layout()
 for(const l of lanes)if(alive(l)){l.win.setBounds(rect[l.id]);l.win.show();l.win.moveTop()}
}
function resurrect(){
 const rect=layout()
 for(let i=0;i<2;i++){
   if(!alive(lanes[i]))make(i,rect[i])
   else lanes[i].win.show()
 }
 bind();look(true)
}
function current(){return lanes.find(l=>alive(l)&&l.win.isFocused())}
function updateView(){
 // Defer a change in page geometry until every held drag or key has ended.
 if(demo===requestedDemo||lanes.some(l=>alive(l)&&busy(l)))return
 demo=requestedDemo
 native.inset(demo?DEMO_TOP:TOP)
 for(const l of lanes)if(alive(l)){
   l.targets=[];l.shiftRect=null
   l.win.setWindowButtonVisibility(!demo)
   l.fit()
   show(l,performance.now())
 }
}
function continuous(l,enabled){
 if(!alive(l))return
 l.tabs.allowTyping(enabled);scope(l)
 const item=Menu.getApplicationMenu()?.getMenuItemById('type-tabs-'+l.id)
 if(item)item.checked=l.tabs.continuous
 note(l,enabled?'Skydive can type in all HTTPS tabs in '+letters[l.id]+' after a click.':
   'Skydive typing is off for all web tabs in '+letters[l.id]+'.')
}
function onBar(l,action,value,manual=true){
 if(!alive(l))return
 switch(action){
 case 'ready':l.barReady=true;l.display='';show(l,performance.now());log('bar-ready',{side:l.id});break
 case 'editing':l.editing=value===true;scope(l);break
 case 'tab-layout':
   if(value?.demo===demo){
     l.targets=validTargets(value,l.pointer.width,l.tab.id,l.tabs.ids(),l.top)
   }
   break
 case 'new-tab':l.tabs.open(START[l.id],manual);break
 case 'select-tab':l.tabs.select(value,manual);break
 case 'close-tab':l.tabs.close(value||l.tab.id,manual);break
 case 'prev-tab':l.tabs.cycle(-1,manual);break
 case 'next-tab':l.tabs.cycle(1,manual);break
 case 'typing':
   if(l.pointer.ready&&allowed(l.page.getURL(),l.id)){
     if(l.tabs.continuous&&!isLab(l.page.getURL(),l.id)&&!isStart(l.page.getURL(),l.id)){
       continuous(l,false);break
     }
     l.text={...textState(),enabled:!l.text.enabled}
     scope(l)
     note(l,l.text.enabled?'Click a field with this Skydive to type. Clipboard shortcuts stay off.':'Skydive typing is off for this page.')
   }
   break
 case 'shift-rect':l.shiftRect=!demo&&validRect(value,l.pointer.width,l.top)?value:null;break
 case 'shift':
   if(value===false)l.shift.release('toolbar')
   else if(!demo&&value===true&&keyReady(l))l.shift.press('toolbar')
   break
 case 'go':l.tabs.go(value);if(manual)l.page.focus();break
 case 'home':l.tabs.go(HOME);break
 case 'stop':stopLane(l,'stopped');break
 case 'reload':if(l.fault)l.tabs.go(l.tab.destination,true);else l.page.reload();break
 case 'back':if(l.page.navigationHistory.canGoBack())l.page.navigationHistory.goBack();break
 case 'forward':if(l.page.navigationHistory.canGoForward())l.page.navigationHistory.goForward();break
 case 'reset':reset();break
 }
}
// The operator can recall prepared tabs by identity. No URLs, sign-ins or
// form contents are copied. If either tab has gone away, leave both alone.
const savedPairs=new Map()
const slots=[1,2,3]
function pairNotice(text){
 for(const l of lanes)if(alive(l))note(l,text,2800,true)
}
function cuePair(slot,save){
 if(lanes.length!==2||!lanes.every(alive))return pairNotice('Open both windows first.')
 if(lanes.some(busy))return pairNotice('Release both controls first.')
 if(save){
   savedPairs.set(slot,lanes.map(l=>l.tab.id))
   pairNotice('Tab pair '+slot+' saved.')
   return
 }
 const ids=savedPairs.get(slot)
 if(!ids||lanes.some(l=>!l.tabs.items.some(t=>t.id===ids[l.id]&&!t.page.isDestroyed())))
   return pairNotice('Save tab pair '+slot+' first.')
 for(const l of lanes){
   l.notice=''
   l.tabs.select(ids[l.id],false)
 }
}
function openPractice(drag){
 if(lanes.some(busy))return pairNotice('Release both controls first.')
 resurrect()
 const urls=drag?DRAG:LAB,isPractice=drag?isDrag:isLab
 if(lanes.some(l=>l.tabs.items.length>=MAX_TABS&&!isPractice(l.page.getURL(),l.id)))
   return pairNotice('Close a tab before testing.')
 stopAll('practice');reset()
 log(drag?'drag-start':'typing-start')
 for(const l of lanes){
   if(!drag)l.forceTouch=false
   if(isPractice(l.page.getURL(),l.id)){l.pointer.center();l.tabs.go(urls[l.id],true)}
   else l.tabs.open(urls[l.id])
 }
 const item=Menu.getApplicationMenu()?.getMenuItemById('other-touch')
 if(!drag&&item)item.checked=false
}
function menus(){
 Menu.setApplicationMenu(Menu.buildFromTemplate([
   {label:'Direct Browser',submenu:[{role:'about'},{type:'separator'},{role:'hide'},{role:'hideOthers'},{role:'unhide'},{type:'separator'},{role:'quit'}]},
   {label:'File',submenu:[
      {label:'New Tab',accelerator:'CmdOrCtrl+T',click(){onBar(current(),'new-tab')}},
      {label:'Close Tab',accelerator:'CmdOrCtrl+W',click(){onBar(current(),'close-tab')}},
      {type:'separator'},
      {label:'Open both windows',accelerator:'CmdOrCtrl+Shift+N',click:resurrect},
      {label:'Open typing test in both windows',accelerator:'CmdOrCtrl+Shift+T',click(){openPractice(false)}},
      {label:'Open drag test in both windows',id:'drag-test',click(){openPractice(true)}},
      {label:'Location',accelerator:'CmdOrCtrl+L',click(){const l=current();if(l){l.editing=true;scope(l);l.win.webContents.focus();l.win.webContents.send('address-focus')}}},
      {label:'Reload',accelerator:'CmdOrCtrl+R',click(){onBar(current(),'reload')}},
      {label:'Open VĀYU',click(){onBar(current(),'home')}},
      {label:'Close Window',accelerator:'CmdOrCtrl+Shift+W',click(){current()?.win.close()}}]},
   {label:'View',submenu:[
     {label:'Demo Mode',id:'demo',type:'checkbox',checked:demo,accelerator:'CmdOrCtrl+Shift+D',click(item){
       requestedDemo=item.checked;updateView()
     }},
     {type:'separator'},
     {label:'Back',accelerator:'CmdOrCtrl+[',click(){onBar(current(),'back')}},
     {label:'Forward',accelerator:'CmdOrCtrl+]',click(){onBar(current(),'forward')}}]},
   {label:'Tab',submenu:[
     {label:'Next Tab',accelerator:'Control+Tab',click(){onBar(current(),'next-tab')}},
     {label:'Previous Tab',accelerator:'Control+Shift+Tab',click(){onBar(current(),'prev-tab')}},
     {type:'separator'},
     {label:'Save current pair',submenu:slots.map(n=>({id:'save-pair-'+n,label:'Pair '+n,click(){cuePair(n,true)}}))},
     ...slots.map(n=>({id:'show-pair-'+n,label:'Show pair '+n,accelerator:'CmdOrCtrl+Alt+'+n,click(){cuePair(n,false)}})),
     {type:'separator'},
     {label:'Typing on this page',id:'type-page',type:'checkbox',enabled:false,click(){onBar(current(),'typing')}},
     ...letters.map((letter,id)=>({label:'Keep Skydive typing on across tabs in '+letter,
       id:'type-tabs-'+id,type:'checkbox',checked:false,click(item){
         if(alive(lanes[id]))continuous(lanes[id],item.checked)
         else item.checked=false
       }})),
     {type:'separator'},
     ...Array.from({length:9},(_,i)=>({label:i===8?'Last Tab':'Tab '+(i+1),accelerator:'CmdOrCtrl+'+(i+1),click(){
       const l=current();if(l)onBar(l,'select-tab',l.tabs.ids().at(i===8?-1:i))
     }}))]},
   {label:'Edit',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]},
   {label:'Pointers',submenu:[
      {label:'Stop both',accelerator:'CmdOrCtrl+.',click(){stopAll('stopped')}},
      ...letters.map((letter,id)=>({label:'Stop '+letter,click(){onBar(lanes[id],'stop')}})),
      {label:'Reset counters',click:reset},
      {label:'Return arrows to start',click(){if(!lanes.some(l=>l.pointer.held))for(const l of lanes)if(alive(l))l.pointer.center()}},
      {label:'Check Skydive sessions',click(){look(true)}},
      {label:'Pair again on the first press',click(){stopAll('pair again');awaiting=true;for(const l of lanes)l.selected=false;reset();bind()}},
      {label:'Swap A and B sources',click(){stopAll('swapped');awaiting=false;reversed=!reversed;bind();reset()}},
      {label:'Independent VĀYU keys',type:'checkbox',checked:independent,click(item){
        stopAll('key mode');independent=item.checked
        for(const l of lanes)if(alive(l))scope(l)
        log('independent',{enabled:independent})
      }},
      {label:'Keep VĀYU drags with their source',type:'checkbox',checked:true,click(item){returnDrags=item.checked}},
      {id:'protect-drags',label:'Protect mouse drags',type:'checkbox',checked:true,click(item){
         if(lanes.some(busy)){item.checked=protectDrags;for(const l of lanes)if(alive(l))note(l,'Release both controls before changing drag protection.',3000,true);return}
         protectDrags=item.checked
         for(const l of lanes)if(alive(l))l.pointer.strictDrag=protectDrags&&!l.touch
      }},
      {id:'other-touch',label:'Use touch on other sites',type:'checkbox',checked:false,click(item){
         stopAll('mode change')
         for(const l of lanes)if(alive(l)){l.forceTouch=item.checked;l.pointer.ready=false;link(l)}
      }},
      {label:'Filter intermediate moves',type:'checkbox',checked:true,click(item){for(const l of lanes){l.pointer.flush();l.pointer.smooth=item.checked}}}]},
   {label:'Window',submenu:[{label:'Place side by side',click:arrange},
     {label:'Keep browsers in front',type:'checkbox',checked:false,click(item){for(const l of lanes)if(alive(l))l.win.setAlwaysOnTop(item.checked,'floating')}},
     {role:'minimize'},{role:'zoom'},{role:'front'}]}]))
}
ipcMain.on('start-open',(e,url)=>{
 const l=lanes.find(l=>alive(l)&&l.page===e.sender)
 if(!l||e.senderFrame!==l.page.mainFrame||!isStart(l.page.getURL(),l.id)||l.loading)return
 l.tabs.go(url)
})
ipcMain.on('toolbar-press',(e,action,value)=>{
 const l=lanes.find(l=>alive(l)&&l.win.webContents===e.sender)
 if(!l||e.senderFrame!==e.sender.mainFrame)return
 onBar(l,action,value)
})
ipcMain.on('typing-observation',(e,kind,exact,crossed)=>{
 const l=lanes.find(l=>alive(l)&&l.page===e.sender)
 if(!l||e.senderFrame!==l.page.mainFrame||!isLab(l.page.getURL(),l.id)||l.loading||
    ![1,2].includes(kind)||![0,1,2].includes(exact)||typeof crossed!=='boolean')return
 const t=l.text,ms=Date.now()-run
 if(kind===1){t.changes++;t.firstChange??=ms;t.lastChange=ms}else t.tab++
 t.exact=exact;t.crossed||=crossed
 log('typing-page',{id:letters[l.id],edit:kind===1,exact,crossed,focus:focusState(l)})
})
ipcMain.on('drag-observation',(e,kind,x,y,zone,pressed)=>{
 const l=lanes.find(l=>pad(l)&&l.page===e.sender)
 if(!l||e.senderFrame!==l.page.mainFrame||!pads()||l.loading)return
 if(!['down','move','up','cancel'].includes(kind)||!['start','end','path','outside'].includes(zone))return
 traces.receive(l.id,kind,x,y,zone,pressed===true)
})
ipcMain.on('instrument-observation',(e,code,value,right)=>{
 const l=lanes.find(l=>alive(l)&&l.page===e.sender)
 if(!l||e.senderFrame!==e.sender.mainFrame||!instrument(l.page.getURL()))return
 const q=l.web
 switch(code){
   case 18:
     if(typeof value==='boolean'&&l.keys.documentFocus!==value){
       l.keys.documentFocus=value
       log('document-focus',{id:letters[l.id],active:value,focus:focusState(l)})
     }
     return
   case 14:case 15:case 16:case 17:{
     const s=l.keys
     if(code===14){l.right=right===true;l.cleaning=false;if(!l.shift.held)s.source='focused'}
     const type=observed(s,code,value,performance.now())
     if(type)log('shift-page',{id:letters[l.id],type,focus:focusState(l),documentFocus:s.documentFocus,
       activated:l.activated,initial:s.initial,peak:s.peak,
       msHeld:type==='down'?0:s.lastMs})
     if(type==='up'){
       l.lastShift=performance.now()+5200
       if(!l.activated&&(s.peak??0)<90)note(l,'Tap and release the open scene once, then hold Shift.',3200)
     }
     if(code===17)l.shift.stop('page lost focus')
     return
   }
   case 13:l.activated=true;return
   case 11:q.type='touch';break
   case 12:q.type='mouse';break
   case 1:case 9:case 10:
     q.presses++;q.held=true;q.surface=code===1?'Stage':code===9?'Slider':'Control'
     if(code!==1&&l.pointer.held)note(l,'This press hit a control. Release and press in the open scene.',2700)
     break
   case 2:if(q.held)q.moves++;return
   case 3:q.ups++;q.held=false;break
   case 4:q.cancels++;q.held=false;break
   case 5:q.blurs++;q.held=false;break
   case 6:q.captures++;break
   case 7:q.lost++;q.held=false;break
   case 8:q.hidden++;q.held=false;break
   default:return
 }
 updateMeter()
 log('instrument',{id:letters[l.id],code,moves:q.moves})
})

function pump(){
 if(stopped)return
 const data=native.pull(),time=performance.now()
 if(data){
   if(data[0]<0){stopAll('overflow');return}
   for(let i=1;i<data.length;i++){
     const sample=data[i],button=demo?-1:buttonHit(sample,lanes,TOP)
     const target=tabHit(sample,lanes)
     if(target)sample[10]=target.lane
     else if(button!==-1&&keyReady(lanes[button]))sample[10]=button
     const hit=sample[10]
     const canPair=hasPair&&alive(lanes[hit])&&lanes[hit].pointer.ready&&!lanes.some(busy)
     const r=resolve(sample,activeProfiles,reversed,awaiting,canPair)
     if(!r)continue
     if(r.choose){
       awaiting=false;reversed=r.reversed;bind()
       log('paired',{reversed,side:r.lane,pid:r.packet[1]})
     }
     const l=lanes[r.lane]
     if(!alive(l))continue
     const age=Math.max(0,data[0]-sample[5])
     if(sample[2]===15){
       if(l.pointer.pid===sample[1]&&age<=600&&!l.text.enabled&&l.pointer.ready&&allowed(l.page.getURL(),l.id))
         note(l,'Keys off. Enable in Tab menu.',3200,true)
       continue
     }
     if(sample[2]===14){
       const shortcut=tabShortcut(sample[7],sample[6],l.tabs.ids())
       if(shortcut&&!awaiting&&age<=600&&l.pointer.pid===sample[1]&&l.win.isVisible()&&!l.win.isMinimized())
         onBar(l,shortcut[0],shortcut[1],false)
       continue
     }
     if(target&&!r.wrong){
       if(age<=600&&target.lane===l.id&&l.pointer.pid===sample[1]&&!awaiting)
         onBar(l,target.action,target.id,false)
       continue
     }
     if(sample[2]===13){sendText(l,sample,age);continue}
     if(sample[2]===11||sample[2]===12){
       if(l.pointer.pid===sample[1]&&(sample[2]===12||(age<=600&&playing(l)&&keyReady(l)))){
         l.play.update(sample[7],sample[2]===11)
       }
       continue
     }
     if(!r.wrong&&(sample[2]>=9||button===r.lane||l.shift.has('button'))){
       const missed=l.keys.blocked
       if(routeShift(l,sample,button===r.lane,keyReady(l)&&!awaiting&&(independent||button===r.lane),age)){
         if(sample[2]===9)log('shift-input',{id:letters[l.id],receiver:letters[hit]||'unknown',
           accepted:missed===l.keys.blocked,pid:sample[1]})
         if(missed!==l.keys.blocked)note(l,'Click the open scene in '+letters[l.id]+' with this session first.')
         continue
       }
     }
     const packet=stageDrag(sample,r,l,lanes[1-r.lane],returnDrags&&r.hit===1-r.lane&&instrumentPair())
     if(packet[10])l.inputs.projected++
     if(packet[2]===2||packet[2]===4){
       l.inputs[packet[2]===2?'drag':'move']++
       l.inputs[r.hit===r.lane?'here':r.hit<0?'outside':'other']++
     }
     if(r.wrong){
       l.text.selected=false
       l.missed++
       if(r.hit===1-l.id){l.refused=true;scope(l)}
       log('miss',{source:letters[r.lane],hit:r.hit})
       note(l,'Missed. Use window '+letters[r.lane]+' only.',2600,true)
       continue
     }
     if((packet[2]===2||packet[2]===7)&&!l.pointer.held)l.orphans++
     if(pad(l))traces.raw(l.id,packet[2],packet[3],packet[4],r.hit===l.id&&l.pointer.valid(packet[3],packet[4]))
     if(age>600){stopLane(l,'late input');continue}
     l.pointer.accept(packet,time-age)
   }
 }
 for(const l of lanes)if(alive(l)){
   l.pointer.tick(time);l.shift.tick(time);l.play.tick(time)
   if(l.keys.dom&&!l.shift.held&&!l.cleaning&&time-l.keys.started>LIMIT+250)stopShift(l,'lost release')
 }
}
let previousSummary=-Infinity
function poll(){
 const now=performance.now()
 updateView()
 const l=current(),item=Menu.getApplicationMenu()?.getMenuItemById('type-page')
 if(item){
   const enabled=!!(l&&l.pointer.ready&&!l.tabs.continuous&&allowed(l.page.getURL(),l.id)&&!isStart(l.page.getURL(),l.id))
   const checked=!!l?.text.enabled
   if(item.enabled!==enabled)item.enabled=enabled
   if(item.checked!==checked)item.checked=checked
 }
 if(now>nextProbe){
   coverage=native.coverage()
   nextProbe=now+1100
 }
 for(const l of lanes)if(alive(l)){
   scope(l)
   if(pad(l)&&!l.loading){
     const stats=pads()?traces.view(l.id):{status:'Open both test tabs'}
     const info={...stats,protected:l.pointer.strictDrag}
     const signature=JSON.stringify(info)
     if(signature!==l.lastPad){l.lastPad=signature;l.page.send('drag-status',info)}
   }
   const audio=l.page.isCurrentlyAudible()&&!l.page.isAudioMuted()
   if(audio)l.activated=true
   if(l.audio!==audio){l.audio=audio;log('sound',{id:letters[l.id],on:audio})}
 }
 updateMeter()
 for(const l of lanes)if(alive(l))show(l,now)
 if(now-previousSummary>205){summary(now);previousSummary=now}
}
app.on('before-quit',()=>{
 stopped=true;stopAll('quit');native.stop();summary(performance.now())
 try{websiteData.flush(profiles)}catch(e){safeError('flush-storage',e)}
})
app.on('window-all-closed',()=>app.quit())
app.on('second-instance',()=>{if(app.isReady())resurrect()})
app.on('activate',(_e,visible)=>{if(lanes.length&&!stopped&&!visible)resurrect()})
app.on('web-contents-created',(_e,w)=>w.on('will-attach-webview',event=>event.preventDefault()))
app.on('login',e=>e.preventDefault())
app.whenReady().then(()=>{
  menus()
  const r=layout()
  for(const i of [0,1])make(i,r[i])
  log('started',{version:app.getVersion(),engine:process.versions.chrome})
  look(true)
  setInterval(pump,8).unref()
  setInterval(poll,65).unref()
  setInterval(()=>look(),3800).unref()
}).catch(e=>{safeError('startup',e);log('startup-line',{line:String(e.stack||'').match(/main\.cjs:\d+:\d+/)?.[0]});app.quit()})
return lanes
}
