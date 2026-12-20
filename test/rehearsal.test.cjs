'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {DragCheck,DRAG,isDrag}=require('../app/drag-check.cjs')
const {DragGuard}=require('../app/drag-guard.cjs')
const {Pointer,Meter}=require('../app/pointer.cjs')
const {allowed}=require('../app/typing.cjs')
const {canOpen}=require('../app/tab-actions.cjs')
test('test pad is scoped to one side, accepts no website typing or site popup',()=>{
 for(const i of [0,1]){
   assert.ok(isDrag(DRAG[i],i))
   for(const u of [DRAG[1-i],DRAG[i]+'?copy',DRAG[i]+'#',DRAG[i]+'/',undefined])assert.ok(!isDrag(u,i))
   assert.ok(!allowed(DRAG[i],i))
   assert.ok(!canOpen({disposition:'foreground-tab',url:DRAG[i]}))
 }
})
test('mouse guard is per tab, single-use and gone even after a thrown dispatch',()=>{
 const a=new DragGuard(),b=new DragGuard()
 const m={type:'mouseMove'},method='Input.dispatchMouseEvent',params={type:'mouseMoved'}
 const page={debugger:{sendCommand:()=>{
   assert.ok(b.blocks(m,true))
   assert.ok(a.blocks({type:'mouseUp'},true))
   assert.equal(a.blocks(m,true),false)
   assert.equal(a.blocks(m,true),true)
   return 1
 }}}
 assert.equal(a.dispatch(page,method,params),1)
 assert.ok(a.blocks(m,true))
 assert.ok(!a.blocks(m,false))
 page.debugger.sendCommand=()=>{throw Error('test')}
 assert.throws(()=>a.dispatch(page,method,params))
 assert.ok(a.blocks(m,true))
})
test('protected mouse preserves queued drag and up through plain moves, wheel or missing modifiers',()=>{
 let t=0
 const events=[],p=new Pointer(0,e=>events.push(e),()=>{},()=>t)
 p.resize(800,520);p.ready=true;p.bind(11);p.strictDrag=true
 const kind=(k,x)=>p.accept([0,11,k,x,200])
 kind(1,50);kind(2,60);kind(4,777);kind(5,788);kind(4,-500)
 t=100;p.tick();kind(4,422);kind(3,715)
 assert.equal(p.count.ignoredMoves,4)
 assert.deepEqual(events.map(e=>[e.type,e.x]),[['mousePressed',50],['mouseMoved',60],['mouseReleased',60]])
 kind(4,677);t=180;p.tick()
 assert.equal(events.at(-1).x,677)
 p.strictDrag=false;kind(1,50);kind(4,77);kind(3,70)
 assert.equal(events.at(-2).x,77)
})
test('keyboard duet clock ignores non-instruments, single pages, long sampling gaps and preserves the old metric',()=>{
 const m=new Meter(),pair=[{held:false},{held:false}]
 function read(t,both=true,stage=[false,false]){m.update(pair,[true,both],t,stage)}
 read(0,true,null);read(125,true,null);read(250)
 for(let n=1;n<=15;n++)read(250+n*100)
 read(1800,false);read(1900);read(2000);read(2300);read(2400)
 assert.equal(m.data().duetMs,1700)
 assert.equal(m.data().longestDuetMs,1500)
 assert.equal(m.data().stageMs,0);assert.equal(m.data().audioMs,0)
 m.reset();assert.equal(m.data().duetMs,0);assert.equal(m.data().longestDuetMs,0)
})
function setup(){
 let t=0
 const trace=new DragCheck(()=>t)
 const send=(i,type,y,x=120)=>trace.send(i,{type,x,y,button:'left'})
 const see=(i,kind,y,zone='path',x=120)=>trace.receive(i,kind,x,y,zone,true)
 const down=i=>{send(i,'mousePressed',100);see(i,'down',100,'start')}
 const move=(i,y)=>{trace.raw(i,2,120,y,true);send(i,'mouseMoved',y);see(i,'move',y)}
 const up=i=>{send(i,'mouseReleased',200);see(i,'up',200,'end')}
 const path=i=>[136,176,200].forEach(y=>move(i,y))
 return {trace,send,see,down,up,path,advance:n=>t+=n}
}
test('pad success needs two completed page paths and sufficient overlap, with either release order',()=>{
 const {trace,down,up,path,advance}=setup()
 down(1);path(1);advance(600);up(1);assert.equal(trace.view(1).status,'Solo complete')
 for(const duration of [499,500,608]){
   down(1);advance(110);down(0);path(0);path(1);advance(duration);up(1)
   assert.equal(trace.view(1).status,'Waiting for peer')
   advance(120);up(0)
   assert.equal(trace.view(1).overlap,duration)
   assert.equal(trace.view(0).status,duration>=500?'Guides matched':'Overlap too short')
 }
 assert.equal(trace.view(1).streak,2);assert.equal(trace.view(0).best,2)
 assert.ok(trace.rows.every(r=>!r.points.length&&r.startX===null))
})
test('perfect delivered guides cannot erase an incoming crossing or wide jump',()=>{
 for(const inside of [false,true]){
   const {trace,down,path,up,advance}=setup()
   down(0);down(1)
   path(0);path(1)
   trace.raw(0,2,410,160,inside) // the page never receives this point
   advance(800);up(1);up(0)
   const row=trace.view(0)
   assert.equal(row.status,inside?'Wide input':'Input outside')
   assert.equal(row.seen,3)
   assert.equal(row.deviation,0)
   assert.equal(row.failed,true)
   assert.equal(trace.view(1).streak,0)
   assert.equal(trace.view(1).status,'Check peer')
 }
})
test('movie preflight checks video, absent, silent and quiet audio tracks and lets a good second track pass',()=>{
 const {describe}=require('./take.cjs')
 const check=(hasVideo,levels)=>describe({seconds:10,hasVideo,levels:levels.map(peakDb=>({peakDb,channels:2}))}).ok
 assert.ok(check(true,[null,-12]))
 assert.ok(!check(true,[]))
 assert.ok(!check(true,[null]))
 assert.ok(!check(false,[-18]))
 assert.ok(!check(true,[-75]))
 assert.ok(check(true,[0]))
})
test('pad rejects page-only diagonal, missing up, capture loss, input interruption and short traces',()=>{
 for(const [failure,why] of [
   [s=>{s.see(0,'move',173,'outside',985);s.up(0)},'Extra page move'],
   [s=>{s.send(0,'mouseReleased',200);s.advance(1501)},'Release missing'],
   [s=>s.see(0,'cancel',140),'Capture lost'],
   [s=>s.trace.stop(0,'stopped'),'Interrupted'],
   [s=>s.up(0),'Too few moves']
 ]){
   const s=setup()
   s.down(0);s.down(1);s.advance(1000);s.path(1)
   if(why!=='Too few moves')s.path(0)
   failure(s);s.up(1)
   assert.equal(s.trace.view(0).status,why)
   assert.equal(s.trace.view(1).streak,0)
 }
})
test('coalesced moves can match a subset in order, but out-of-order input fails',()=>{
 for(const outOfOrder of [false,true]){
   const s=setup()
   s.down(0)
   for(const y of [120,140,160,180,200]){
     s.trace.raw(0,2,120,y,true)
     s.send(0,'mouseMoved',y)
   }
   for(const y of (outOfOrder?[140,120,200]:[140,180,200]))s.see(0,'move',y)
   s.up(0)
   assert.equal(s.trace.view(0).status,outOfOrder?'Extra page move':'Solo complete')
 }
})
