'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {Pointer,Meter}=require('../app/pointer.cjs')
const {profile,unique,stores}=require('../app/owners.cjs')
const {resolve,stageDrag}=require('../app/pairing.cjs')
const {command}=require('../app/contact.cjs')
const {isSecure,address,instrument}=require('../app/policy.cjs')

function scene(){
 let t=0
 const events=[[],[]]
 const pair=[0,1].map(i=>{
   const p=new Pointer(i,d=>events[i].push(d),()=>{},()=>t)
   p.resize(800,600);p.ready=true;p.bind(100+i);p.standBy()
   return p
 })
 const take=(i,k,x=400,y=350,source=100+i,dx=0,dy=0)=>pair[i].accept([i,source,k,x,y,0,0,1,dx,dy])
 return {events,pair,take,time:()=>t,tick:(ms)=>{t+=ms;pair.forEach(p=>p.tick(t))}}
}
test('the two independent renderers receive their own presses, moves and releases',()=>{
 const {take,pair,events,tick}=scene()
 take(0,1);tick(60);take(1,1)
 for(let i=0;i<150;i++){
   take(0,2,350+i,270);take(1,2,500-i,210)
   tick(100)
 }
 assert.ok(pair.every(p=>p.held&&p.count.moves===150))
 assert.equal(events[0][150].x,499);assert.equal(events[1][150].x,351)
 assert.ok(events[1].every(e=>e.buttons===1))
 take(0,3,-100,10)
 assert.ok(!pair[0].held&&pair[1].held)
 take(1,2,256,134);tick(70);take(1,3)
 assert.equal(events[1].at(-2).x,256)
 for(const e of events){assert.equal(e.at(-1).type,'mouseReleased');assert.equal(e.at(-1).buttons,0)}
})
test('sender identity wins over window focus, missing down and crossing',()=>{
 const {take,events,tick,pair}=scene()
 take(0,1);take(1,1)
 take(1,3,150,100,100);take(0,3,450,450,101)
 take(0,1,100,180,0);take(0,2,1200,40);take(1,2,-515,376)
 tick(100)
 assert.ok(pair.every(p=>p.held))
 assert.deepEqual(events.map(a=>a.length),[1,1])
 take(1,3);take(1,2,35,27);take(0,2,20,40);tick(90)
 assert.equal(events[1].length,2);assert.equal(events[0].at(-1).x,20)
 assert.ok(pair[0].held)
})
test('short bursts stay independent, mouse-up flushes only its own final point',()=>{
 const {take,events,tick,pair}=scene()
 take(1,1);take(0,1)
 take(0,2,780,50);tick(15);take(1,2,10,50);tick(16)
 take(0,2,390,140);take(1,2,420,156);take(1,3)
 assert.equal(events[0].length,1);assert.equal(events[1][1].x,420)
 tick(60);assert.equal(events[0][1].x,390)
 assert.equal(pair[0].count.moves,1)
})
test('hover, wheel, secondary button and unpaired input',()=>{
 const {take,pair,events,tick}=scene()
 take(0,4,150,81);tick(60);assert.equal(events[0][0].buttons,0)
 take(0,5,200,170,100,5,-8)
 assert.equal(events[0].at(-1).deltaY,-8)
 take(1,6);take(1,7,12,25);take(1,8)
 assert.equal(events[1].at(-2).buttons,2)
 assert.equal(events[1].at(-1).button,'right')
 pair[1].bind(0);take(1,1);assert.ok(!pair[1].held)
})
test('a changed source, stale hold, resize and emergency stop all end input',()=>{
 const {take,pair,events,tick}=scene()
 take(0,1);take(1,1);take(0,2,24,50)
 pair[0].bind(300);tick(100)
 assert.equal(events[0].at(-1).type,'mouseReleased')
 assert.equal(events[0].length,2)
 assert.ok(pair[1].held)
 tick(20100);assert.ok(!pair[1].held)
 take(1,1);pair[1].resize(700,500)
 assert.ok(!pair[1].held)
 take(1,1);pair[1].stop('escape');take(1,2,12,18);tick(100)
 assert.equal(events[1].at(-1).type,'mouseReleased')
})
test('overlap counts held and sounding separately and checks the surviving pointer',()=>{
 const {take,pair,time,tick}=scene()
 const m=new Meter(),step=audio=>{m.update(pair,audio,time());tick(100)}
 take(1,1);step([false,true]);take(0,1)
 for(let i=0;i<50;i++){take(0,2,200+i,300);take(1,2,250-i,350);step([true,i<35])}
 take(1,3);step([true,false]);take(0,2,230,190);step([true,false]);take(0,3);step([false,false])
 assert.equal(m.data().overlapMs,5000)
 assert.equal(m.data().audioMs,3400)
 assert.equal(m.data().movesAfterRelease,1)
 assert.ok(m.data().longestMotionMs>4600)
})
test('profile discovery refuses ambiguous pairs and unrecognized senders',()=>{
 const {unambiguous}=require('../app/owners.cjs')
 assert.deepEqual(unambiguous([[1,22],[0,11]]),[11,22])
 assert.deepEqual(unambiguous([[1,22]]),[0,22])
 for(const bad of [[[0,11],[1,11]],[[0,11],[0,22]],[[0,11],[-1,22]],[[0,11],[1,22],[0,33]]]){
   assert.deepEqual(unambiguous(bad),[0,0])
 }
})
test('duplicate profiles never guess which PID to use',()=>{
 const record=stores.map(s=>'n'+s+'local/primary.sqlite3')
 assert.equal(profile(record[0]),0);assert.equal(profile(record[1]),1)
 assert.equal(profile(record.join('\n')),-1)
 assert.equal(profile(''),-1);assert.deepEqual(unique([[0,14],[0,15],[1,35]]),[0,35])
})
test('either Skydive process can claim either window first and cannot steal the other hold',()=>{
 const profiles=[42,57]
 for(const pid of profiles)for(const target of [0,1]){
  const event=(sender,kind,hit)=>[0,sender,kind,0,0,0,0,1,0,0,hit,hit===0?52:952,105,hit===1?28:-872,105]
  const r=resolve(event(pid,1,target),profiles,false,true,true)
  assert.equal(r.lane,target);assert.ok(r.choose)
  assert.equal(r.packet[3],target?28:52)
  const second=profiles.find(v=>v!==pid)
  const next=resolve(event(second,1,1-target),profiles,r.reversed,false,true)
  assert.equal(next.lane,1-target);assert.ok(!next.wrong&&!next.choose)
  const steal=resolve(event(pid,1,1-target),profiles,r.reversed,false,true)
  assert.ok(steal.wrong)
  assert.equal(steal.lane,target)
  const up=resolve(event(pid,3,1-target),profiles,r.reversed,false,true)
  assert.equal(up.lane,target);assert.ok(!up.wrong&&!up.choose)
 }
})
test('hover, outside press, unpaired ID or a non-ready page cannot change the pair',()=>{
 const sample=[0,42,4,-10,10,0,0,0,0,0,1,-10,10,80,10]
 assert.ok(!resolve(sample,[42,57],false,true,true).choose)
 sample[2]=1
 assert.ok(!resolve(sample,[42,57],false,true,false).choose)
 assert.equal(resolve(sample,[43,57],false,true,true),null)
 sample[10]=-1
 assert.ok(!resolve(sample,[42,57],false,true,true).choose)
})
test('page transport is HTTPS only and instrument observation is scoped to the named site',()=>{
 assert.equal(address('playtime.sh/vayu'),'https://playtime.sh/vayu')
 assert.ok(instrument('https://playtime.sh/vayu'))
 assert.ok(!instrument('https://playtime.sh.example.org/vayu'))
 assert.ok(!instrument('https://playtime.sh/vayu/demo'))
 for(const x of ['http://site.invalid','file:///tmp/x','data:,html','javascript:void(0)','https://u:pw@example.com','about:blank']){
   assert.equal(address(x),'');assert.ok(!isSecure(x))
 }
})
test('independent touch identifiers and an empty touch end for each renderer',()=>{
 const {take,pair,events,tick}=scene()
 take(0,1);take(1,1)
 take(0,4,480,200);take(1,2,490,230);tick(55)
 take(1,3);take(0,3)
 for(let i=0;i<2;i++){
  const out=events[i].map(e=>command(i,e,true))
  assert.ok(out.every(([method])=>method==='Input.dispatchTouchEvent'))
  assert.deepEqual(out.map(([,e])=>e.type),['touchStart','touchMove','touchEnd'])
  assert.equal(out[0][1].touchPoints[0].id,i+1)
  assert.equal(out[1][1].touchPoints[0].id,i+1)
  assert.deepEqual(out[2][1].touchPoints,[])
  assert.equal(pair[i].count.moves,1)
 }
})
test('idle hovers, secondary clicks and scrolling stay mouse input in touch mode',()=>{
 const {take,events,tick}=scene()
 take(0,4,480,200);tick(55);take(0,5,100,100,100,0,-40)
 take(0,6);take(0,8)
 assert.equal(events[0].length,4)
 for(const e of events[0])assert.equal(command(0,e,true)[0],'Input.dispatchMouseEvent')
})
test('the virtual overlap cannot stand in for two accepted VĀYU presses',()=>{
 const {take,pair,time,tick}=scene()
 const m=new Meter(),sample=(a,b)=>m.update(pair,[true,true],time(),[a,b])
 take(0,1);take(1,1);sample(false,false)
 tick(6);sample(true,true)
 tick(35);sample(true,false)
 for(let i=0;i<100;i++){tick(100);sample(true,false)}
 assert.equal(m.data().stageMs,35)
 assert.equal(m.data().overlapMs,10041)
 assert.equal(m.data().audioMs,0)
 take(1,3);sample(true,false)
 take(1,1);sample(true,true)
 for(let i=0;i<30;i++){tick(100);sample(true,true)}
 take(0,3);sample(false,true)
 assert.equal(m.data().stageMs,3000)
 assert.equal(m.data().audioMs,3000)
 assert.equal(m.data().overlapMs,10041)
 m.reset()
 assert.equal(m.data().stageMs,0)
})
test('returning an arrow to the start sends no web input and cannot move an active press',()=>{
 const {take,pair,events}=scene()
 const start=pair[0].point
 take(0,1,34,56)
 pair[0].center()
 assert.deepEqual(pair[0].point,{x:34,y:56})
 take(0,3,34,56)
 pair[0].center()
 assert.deepEqual(pair[0].point,start)
 assert.equal(events[0].length,2)
})
test('a real drag over the peer surface returns to its own live touch, including after the other release',()=>{
 const {take,pair,events,tick}=scene()
 const sides=pair.map(pointer=>({pointer,touch:true,web:{type:'touch',held:true,surface:'Stage'}}))
 pair[1].resize(1600,1200)
 take(0,1);take(1,1)
 for(let n=0;n<240;n++){
   if(n===180)take(1,3)
   const sample=[0,100,2,-10,-10,0,0,1,0,0,1,1320+n,320,420+n*2,640]
   const r=resolve(sample,[100,101],false,false,false)
   pair[0].accept(stageDrag(sample,r,sides[0],sides[1],true))
   if(n<180)take(1,2,600-n,735)
   tick(130)
 }
 assert.ok(pair[0].held&&!pair[1].held)
 assert.equal(pair[0].count.projected,240)
 assert.equal(pair[0].count.timeouts,0)
 assert.deepEqual(pair[0].point,{x:449,y:320})
 assert.deepEqual(pair[1].point,{x:421,y:735})
 assert.equal(events[1].length,182)
 take(0,3);assert.equal(events[0].at(-1).type,'mouseReleased')
})
test('no cross-window translation for clicks, hovers, controls, unknown sources or other pages',()=>{
 const {take,pair,tick}=scene()
 const [a,b]=pair.map(pointer=>({pointer,touch:true,web:{type:'touch',held:true,surface:'Stage'}}))
 const projected=(kind,active=true)=>{
   const sample=[0,100,kind,0,0,0,0,1,0,0,1,1070,200,260,200]
   const r=resolve(sample,[100,101],false,false,false)
   return stageDrag(sample,r,a,b,active)
 }
 assert.equal(projected(2)[3],1070);take(0,1)
 for(const n of [1,3,4,5,6,7,8])assert.equal(projected(n)[3],1070)
 assert.equal(projected(2,false)[3],1070)
 a.web.surface='Control';assert.equal(projected(2)[3],1070)
 a.web.surface='Stage';a.web.held=false;assert.equal(projected(2)[3],1070)
 a.web.held=true;b.touch=false;assert.equal(projected(2)[3],1070)
 b.touch=true;assert.equal(projected(2)[3],260)
 pair[0].accept(projected(2));tick(25);take(0,2,234,212);tick(70)
 assert.deepEqual(pair[0].point,{x:234,y:212})
 assert.equal(pair[0].count.projected,0)
 pair[0].bind(222);take(0,1,160,220,222);assert.equal(projected(2)[3],1070)
})
