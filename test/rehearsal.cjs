'use strict'
// Run with npm run test:rehearsal. Uses the real app router and real, hidden
// Chromium renderers. Synthetic sources never leave this test's Electron app.
const assert=require('node:assert/strict')
const {setTimeout:delay}=require('node:timers/promises')
const {join}=require('node:path'),fs=require('node:fs')
function listen(){
 document.body.innerHTML='<canvas width=1024 height=600 style="touch-action:none"></canvas>'
 window.seen=[]
 for(const kind of ['pointerdown','pointermove','pointerup','pointercancel','gotpointercapture','lostpointercapture','mousemove']){
   window.addEventListener(kind,e=>{
     if(!e.isTrusted)return
     if(kind==='pointerdown')e.target.setPointerCapture(e.pointerId)
     seen.push([kind,e.clientX,e.clientY,e.buttons])
   },true)
 }
 return true
}
async function exercise(ctx){
 const {lanes,send,pending,inPage,both,at,wait,idle,base,Menu,stage}=ctx
 const menu=id=>Menu.getApplicationMenu().getMenuItemById(id)
 const guard=menu('protect-drags')
 assert.ok(guard.checked)
 menu('save-pair-1').click()
 const point=(i,k,h,x,y)=>{
   // h identifies which viewport the source is actually over.
   send(i,k,h,x,y)
   const z=pending.at(-1),gap=lanes[0].pointer.width+16
   z[11]=x+(h===1?gap:0);z[13]=x-(h===0?gap:0)
 }
 const listenAt=i=>inPage(i,'('+listen.toString()+')()')
 const clear=i=>inPage(i,'seen.splice(0)')
 const read=i=>inPage(i,'seen')
 const started=i=>wait(()=>lanes[i].pointer.held,'button down '+i)
 const ended=i=>wait(()=>!lanes[i].pointer.held,'button up '+i)
 const other=(i,x,y,drag=false,type='mouseMove')=>{
   // Competing Chromium input deliberately bypasses our app's PID router.
   // No system events, no other applications or real browser sessions.
   lanes[i].page.sendInputEvent({type,x,y,button:'left',clickCount:type==='mouseMove'?0:1,
      modifiers:drag?['leftButtonDown']:[]})
 }
 const unrelated=i=>i?-132:lanes[i].pointer.width+180
 const down=i=>point(i,1,i,158+i*122,110)
 const move=(i,y)=>point(i,2,i,158+i*122,y)
 const up=i=>point(i,3,1-i,60,230) // valid owner's release over the other window
 const moved=async(i,y)=>{
   await wait(async()=>(await read(i)).some(e=>e[0]==='pointermove'&&e[2]===y),'page move '+i+' at '+y)
 }
 stage('unprotected control')
 await both(i=>{lanes[i].tabs.open(base);return at(i,base)})
 await both(listenAt)
 guard.click()
 assert.ok(!guard.checked&&lanes.every(l=>!l.pointer.strictDrag))
 down(0);await started(0)
 move(0,164);await moved(0,164)
 // Put the unrelated drag into a captured page *before* the unpressed
 // hover takes capture away. Confirm both injected faults in the renderer.
 // A fixed sleep can let Chromium combine adjacent mouse moves in hidden tabs.
 const wrongX=unrelated(0)
 const crossing=e=>e[0]==='pointermove'&&e[1]===wrongX&&e[2]===132&&e[3]===1
 const observed=(predicate,why)=>wait(async()=>(await read(0)).some(predicate),why)
 await observed(e=>e[0]==='gotpointercapture','capture before the competing drag')
 other(0,wrongX,132,true)
 await observed(crossing,'out-of-bounds control input while captured')
 other(0,335,130)
 await observed(e=>e[0]==='lostpointercapture','unpressed input releasing capture')
 move(0,230);await moved(0,230);up(0);await ended(0)
 await observed(e=>e[0]==='pointerup','release after capture loss')
 const bad=await clear(0)
 const capture=bad.findIndex(e=>e[0]==='gotpointercapture')
 const out=bad.findIndex(crossing),loss=bad.findIndex(e=>e[0]==='lostpointercapture')
 const released=bad.findIndex(e=>e[0]==='pointerup')
 assert.ok(capture>=0&&capture<out&&out<loss&&loss<released,JSON.stringify(bad))
 console.log('CONTROL protection off reproduced a premature capture loss and an out-of-bounds point on A')
 guard.click()
 assert.ok(guard.checked&&lanes.every(l=>l.pointer.strictDrag))
 stage('single strokes')
 for(const i of [0,1]){
   const j=1-i
   for(const activity of ['idle','hover','click']){
     await both(clear);down(i);await started(i);move(i,167);await moved(i,167)
     if(activity!=='idle'){
       point(j,4,i,349,189)
       point(j,4,j,453,208)
       other(i,726,201)
       other(i,unrelated(i),130,true)
       // A plain hover tagged as the holder was another path in 1.9.1.
       point(i,4,i,715,200)
     }
     if(activity==='click'){down(j);await started(j);up(j);await ended(j)}
     await delay(170)
     move(i,250);await moved(i,250);up(i);await ended(i);await idle()
     verify(await read(i),i,[167,250])
     if(activity==='click')assert.equal((await read(j)).filter(e=>e[0]==='pointerup').length,1)
   }
 }
 console.log('PASS A then B stayed on path with the other side idle, hovering and clicking')
 function verify(trace,i,ys){
   const events=kind=>trace.filter(e=>e[0]===kind)
   const index=kind=>trace.findIndex(e=>e[0]===kind)
   const x=158+i*122
   assert.equal(events('pointerdown').length,1)
   assert.equal(events('pointerup').length,1)
   assert.equal(events('pointercancel').length,0)
   assert.equal(events('gotpointercapture').length,1)
   assert.equal(events('lostpointercapture').length,1)
   assert.ok(index('lostpointercapture')>index('pointerup'),JSON.stringify(trace))
   assert.ok(trace.every(e=>e[1]===x),JSON.stringify(trace))
   for(const t of ['pointermove','mousemove']){
     assert.deepEqual(events(t).map(e=>[e[2],e[3]]),ys.map(y=>[y,1]))
   }
 }
 let trials=0,low=Infinity
 const t0=lanes.map(l=>[l.inputs.blockedMotion,l.inputs.blockedButtons,l.pointer.count.ignoredMoves])
 for(const lead of [0,1]){
   const j=1-lead
   for(let n=0;n<10;n++){
     stage('overlapping drags '+lead+' first, round '+(n+1))
     await both(clear)
     down(lead);await started(lead)
     down(j);await started(j)
     if(!n){
       guard.click()
       assert.ok(guard.checked&&lanes.every(l=>l.pointer.held))
     }
     const start=performance.now()
     for(const y of [152,198,244]){
       await both(i=>move(i,y));await both(i=>moved(i,y))
       for(const i of [0,1]){
         point(i,4,i,717,y+10)
         point(i,4,1-i,50,y-4)
         other(i,420,125)
         other(i,unrelated(i),y,true)
         other(i,158+i*122,y) // even a same-pixel unpressed hover can break capture
         other(i,310,120,false,'mouseUp')
         other(i,311,120,true,'mouseDown')
       }
     }
     await idle()
     low=Math.min(low,performance.now()-start)
     const release=n%2?lead:j
     up(release);await ended(release)
     assert.ok(lanes[1-release].pointer.held)
     move(1-release,289);await moved(1-release,289);up(1-release);await ended(1-release)
     await idle()
     for(const i of [0,1])verify(await read(i),i,i===release?[152,198,244]:[152,198,244,289])
     trials++
   }
   console.log('PASS 10/10 overlapping trials with '+'AB'[lead]+' first, alternating releases, surviving drag continues')
 }
 for(const i of [0,1]){
   const l=lanes[i]
   const diff=[l.inputs.blockedMotion,l.inputs.blockedButtons,l.pointer.count.ignoredMoves].map((v,k)=>v-t0[i][k])
   console.log('REJECTED','AB'[i],JSON.stringify({motion:diff[0],edges:diff[1],taggedPlain:diff[2]}))
   assert.ok(diff[0]>=trials*9&&diff[1]>=trials*6&&diff[2]>=trials*6)
   await clear(i);other(i,314,202);await moved(i,202)
   assert.ok((await read(i)).some(e=>e[0]==='pointermove'&&e[1]===314&&e[3]===0))
 }
 console.log('PASS 40 captured paths, no stray points, no early releases, shortest joint hold '+Math.round(low)+' ms, ordinary hover restored')
 stage('cross-origin embedded canvas')
 await both(i=>inPage(i,'document.body.innerHTML="<iframe src=https://hotels.invalid/ height=420 width=700></iframe>";true'))
 const frame=i=>lanes[i].page.mainFrame.frames[0]
 await both(i=>wait(()=>frame(i)?.url?.startsWith(ctx.hotel),'test subframe'))
 await both(i=>frame(i).executeJavaScript('('+listen.toString()+')()'))
 await both(down);await both(started);await delay(40)
 for(const y of [178,222]){
   await both(i=>move(i,y));await delay(115)
   await both(i=>other(i,319,y,true))
 }
 await both(up);await both(ended);await idle()
 for(const i of [0,1]){
   const trace=await frame(i).executeJavaScript('seen')
   const moves=trace.filter(e=>e[0]==='pointermove')
   assert.deepEqual(moves.map(e=>e.slice(1)),[[126+i*122,146,1],[126+i*122,190,1]])
   assert.equal(trace.filter(e=>e[0]==='pointerup').length,1)
 }
 console.log('PASS frame-relative coordinates and captured drags in two embedded pages')
 await testPads(ctx,point,other)
 await formsAndCues(ctx,point)
}
module.exports=exercise

async function testPads(ctx,point,other){
 const {lanes,load,both,at,inPage,wait,stage,Menu,screen,tmp}=ctx
 const menu=id=>Menu.getApplicationMenu().getMenuItemById(id)
 const {DRAG}=load('drag-check.cjs')
 const latest=()=>JSON.parse(fs.readFileSync(join(tmp,'Many Skydives','latest.json'),'utf8'))
 stage('local test pads')
 menu('drag-test').click()
 await both(i=>at(i,DRAG[i]))
 await wait(()=>latest().dragCheck?.length===2,'local test status')
 assert.ok(lanes.every(l=>!l.text.enabled&&!l.touch&&l.pointer.strictDrag))
 const pads=lanes.map(l=>l.tab.id)
 menu('save-pair-3').click()
 const pts=await both(i=>inPage(i,'["start","end"].map(id=>{const b=document.getElementById(id).getBoundingClientRect();return [Math.round(b.left+b.width/2),Math.round(b.top+b.height/2)]})'))
 const sample=(i,kind,n,dx=0)=>{
   const [[x,y],[,end]]=pts[i]
   point(i,kind,i,x+dx,Math.round(y+(end-y)*n/12))
 }
 const status=(i,txt)=>wait(()=>inPage(i,'document.getElementById("status").textContent==='+JSON.stringify(txt)),'status '+txt)
 await screen(0,'drag-ready',false)
 for(let lead=0;lead<2;lead++){
   sample(lead,1,0);await status(lead,'Dragging')
   sample(1-lead,1,0);await status(1-lead,'Dragging')
   menu('show-pair-1').click()
   assert.deepEqual(lanes.map(l=>l.tab.id),pads)
   assert.ok(lanes.every(l=>l.pointer.held))
   for(let n=1;n<=12;n++){
     for(const i of [0,1]){
       sample(i,2,n)
       other(i,i?-160:lanes[0].pointer.width+112,244,true)
       sample(i,4,n,79)
     }
     await delay(104)
   }
   sample(1-lead,3,12)
   await status(1-lead,'Waiting for peer')
   sample(lead,3,12)
   await both(i=>status(i,'Guides matched'))
   await wait(()=>latest().dragCheck?.every(s=>s.streak===lead+1),'counted both paths')
   const stats=latest().dragCheck
   console.log('MEASURED',JSON.stringify(stats))
   for(const row of stats){
     assert.equal(row.raw,12);assert.equal(row.plain,12);assert.ok(row.blocked>=12)
     assert.equal(row.extra,0);assert.equal(row.sent,12);assert.equal(row.seen,12)
     assert.ok(row.overlap>1000)
     assert.ok(!row.failed)
   }
 }
 await both(i=>screen(i,'clean-'+i,false))
 sample(0,1,0);await status(0,'Dragging')
 for(let n=1;n<=12;n+=2){sample(0,2,n,n===7?100:0);await delay(105)}
 sample(0,2,12);await delay(90)
 sample(0,3,12)
 await status(0,'Left the line')
 await wait(()=>latest().dragCheck?.[0].failed,'detect routed deviation')
 assert.equal(latest().dragCheck[0].wide,1)
 assert.equal(latest().dragCheck[0].streak,0)
 assert.equal(latest().dragCheck[0].best,2)
 await screen(0,'off-line',false)
 console.log('PASS new drag check measures both orderings, flags actual sender drift, clears the streak')
}
async function formsAndCues(ctx,point){
 const {lanes,base,both,at,wait,stage,Menu,send,idle,type,tap,inPage,inBar,screen,HOME,tmp}=ctx
 const menu=id=>Menu.getApplicationMenu().getMenuItemById(id)
 stage('typing feedback')
 await both(i=>{lanes[i].tabs.open(base);return at(i,base)})
 const forms=lanes.map(l=>l.tab.id)
 const keys=(i,v)=>wait(()=>inBar(i,'!document.getElementById("keyState").hidden&&document.getElementById("keyState").textContent==='+JSON.stringify(v)),'typing state '+v)
 const values=()=>both(i=>inPage(i,'document.getElementById("place").value'))
 await both(i=>keys(i,'Keys off'))
 await both(i=>tap(i,'#place'))
 send(0,15,1,0,0,0,0)
 await wait(()=>inBar(0,'document.body.classList.contains("warning")&&document.getElementById("notice").textContent.includes("Keys off")'),'disabled hint')
 assert.ok(!lanes[1].notice)
 assert.deepEqual(await values(),['',''])
 await screen(0,'keys-off')
 for(const i of [0,1])menu('type-tabs-'+i).click()
 await both(i=>keys(i,'Click field'))
 type(1,'not allowed')
 await idle();assert.deepEqual(await values(),['',''])
 await both(i=>tap(i,'#place'))
 await both(i=>keys(i,'Keys → '+'AB'[i]))
 for(let j=0;j<8;j++){
   type(0,'Cebu Bay'[j]);type(1,'Room two'[j]);await delay(30)
 }
 assert.deepEqual(await values(),['Cebu Bay','Room two'])
 await both(i=>screen(i,'typing-'+i))
 send(1,13,0,0,0,4,9)
 await wait(()=>inBar(1,'document.body.classList.contains("warning")&&document.getElementById("notice").textContent.includes("Paste blocked")'),'paste hint')
 assert.deepEqual(await values(),['Cebu Bay','Room two'])
 assert.ok(!lanes[0].notice)
 console.log('PASS typing off, click required, ready and paste blocked, separate interleaved edits')
 stage('recall saved tab pairs')
 menu('save-pair-2').click()
 menu('show-pair-1').click()
 await both(i=>at(i,HOME))
 menu('show-pair-2').click()
 await both(i=>at(i,base))
 assert.deepEqual(lanes.map(l=>l.tab.id),forms)
 assert.deepEqual(await values(),['Cebu Bay','Room two'])
 assert.ok(lanes.every(l=>!l.text.selected&&l.text.enabled))
 await both(i=>keys(i,'Click field'))
 const pad=lanes[0].tabs.items[2]
 lanes[0].tabs.close(pad.id)
 await wait(()=>!lanes[0].tabs.items.includes(pad),'close saved tab')
 menu('show-pair-3').click()
 assert.deepEqual(lanes.map(l=>l.tab.id),forms)
 console.log('PASS tab pair recall by identity retains both edits, refuses during holds or when either tab is gone')
 const dir=join(tmp,'Many Skydives')
 const logs=fs.readdirSync(dir).filter(n=>/\.jsonl?$/.test(n)).map(n=>fs.readFileSync(join(dir,n),'utf8')).join('\n')
 assert.doesNotMatch(logs,/Cebu Bay|Room two|not allowed|flights\.invalid|hotels\.invalid|drag\/a|startX|points|clientX/)
 console.log('PASS no form contents, URLs or coordinate paths in the test logs')
}
