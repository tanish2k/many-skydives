'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {Shift,stats,routeShift,focusState,selectInstrument,buttonHit,validRect,observed,shiftCommand,LIMIT,protects}=require('../app/shift.cjs')
const {resolve}=require('../app/pairing.cjs')
const {next}=require('./preflight.cjs')
function fixture(){
 let time=0
 const profiles=[202,101]
 const events=[[],[]],lanes=[0,1].map(id=>({
   id,keys:stats(),pointer:{pid:profiles[1-id],held:false},shiftRect:[810,11,909,43],
   shift:new Shift((down,right,source)=>events[id].push({down,right,source}),()=>time)
 }))
 const sample=(id,k,hit=1-id,right=false)=>[hit,profiles[1-id],k,0,0,time,0,right?2:1,0,0,hit,850,-70,850,-70,-1]
 const take=(id,k,right=false,ready=true,ms=0)=>{
   const row=sample(id,k,1-id,right)
   const r=resolve(row,profiles,true,true,true)
   assert.ok(r&&!r.choose&&!r.wrong&&r.lane===id)
   return routeShift(lanes[r.lane],row,false,ready,ms)
 }
 return {events,lanes,take,sample,tick:ms=>{time+=ms;lanes.forEach(l=>l.shift.tick())}}
}
test('the target is the paired PID even when the other browser got the keyboard event',()=>{
 const {lanes,events,take}=fixture()
 take(0,9);take(1,9,true);take(0,9)
 assert.ok(lanes.every(l=>l.shift.held))
 assert.equal(events[0].length,1)
 take(0,10)
 assert.ok(!lanes[0].shift.held&&lanes[1].shift.held)
 take(1,10,true)
 assert.deepEqual(events.map(items=>items.map(e=>[e.down,e.right])),[[[true,false],[false,false]],[[true,true],[false,true]]])
 assert.deepEqual(lanes.map(l=>l.keys.redirected),[2,1])
})
test('unmatched senders, missed presses, stale or unavailable targets cannot start a hold',()=>{
 const {take,sample,lanes,events}=fixture()
 const row=sample(0,9)
 row[1]=333
 assert.equal(resolve(row,[202,101],true,false,false),null)
 assert.equal(routeShift(lanes[0],row,false,true,0),false)
 take(0,9,false,false);take(0,9,false,true,601)
 lanes[0].refused=true;take(0,9)
 assert.equal(lanes[0].keys.blocked,3)
 assert.equal(events[0].length,0)
 take(1,9);take(1,10,false,false,4900)
 assert.equal(events[1].length,2)
})
test('a virtual button respects the actual toolbar rectangle and releases over its peer',()=>{
 const {lanes,sample,events}=fixture()
 const row=sample(1,1,-1)
 assert.equal(buttonHit(row,lanes,96),-1)
 row[15]=1
 assert.equal(buttonHit(row,lanes,96),1)
 const r=resolve([...row.slice(0,10),1,...row.slice(11)],[202,101],true,true,true)
 assert.ok(r.choose&&r.lane===1&&!r.wrong)
 assert.ok(routeShift(lanes[1],row,true,true,0))
 assert.ok(routeShift(lanes[1],sample(1,2,0),false,true,0))
 assert.ok(routeShift(lanes[1],sample(1,3,0),false,true,0))
 assert.deepEqual(events[1].map(e=>e.down),[true,false])
 assert.equal(events[0].length,0)
 for(const bad of [[0,0,500,99],[1,2,72,140],undefined,null,{},[1,3,NaN,12]])assert.ok(!validRect(bad,940,96))
 assert.ok(validRect(lanes[1].shiftRect,940,96))
 row[14]=-97;assert.equal(buttonHit(row,lanes,96),-1)
 row[14]=-70;row[13]=909;assert.equal(buttonHit(row,lanes,96),-1)
 row[13]=855;row[10]=0;assert.equal(buttonHit(row,lanes,96),-1)
})
test('mixed button and key holds are balanced, idempotent and time limited',()=>{
 const {tick,take,lanes,events}=fixture()
 take(0,9,true);tick(8000)
 lanes[0].shift.press('button');take(1,9)
 tick(LIMIT-8000)
 assert.ok(lanes.every(l=>l.shift.held))
 assert.ok(!lanes[0].shift.has('right'))
 assert.equal(events[0].length,1)
 tick(8000)
 assert.ok(lanes.every(l=>!l.shift.held))
 assert.equal(events[0][1].source,'timeout')
 assert.equal(events[0][1].right,true)
 take(1,10);take(1,9);lanes[1].shift.stop('navigation');take(1,10)
 assert.equal(events[1].length,4)
})
test('a virtual press selects its own instrument without changing macOS or toolbar focus',()=>{
 const calls=[]
 const win={focus:()=>calls.push('window'),isFocused:()=>calls.length>0,isDestroyed:()=>false,webContents:{isFocused:()=>calls.length===1}}
 const page={focus:()=>calls.push('page'),isFocused:()=>calls.length===2,isDestroyed:()=>false}
 assert.equal(focusState({win,page}),'background')
 const l={win,page,refused:true}
 selectInstrument(l)
 assert.ok(l.selected&&!l.refused)
 assert.deepEqual(calls,[])
 assert.equal(focusState(l),'background')
 calls.push('window');selectInstrument(l)
 assert.equal(focusState(l),'toolbar')
 assert.deepEqual(calls,['window'])
})
test('a competing Shift release cannot end an owned press, and the requested release passes',()=>{
 const {lanes,take}=fixture()
 const key=(code='ShiftLeft',type='keyUp')=>protects(lanes[0].shift,{type,code})
 assert.equal(key(),false);take(0,9)
 assert.equal(key(),true);assert.equal(key('ShiftRight'),false)
 assert.equal(key('ShiftLeft','keyDown'),false)
 assert.equal(key('KeyA'),false)
 take(0,10);assert.equal(key(),false)
})
test('trusted page feedback is distinct from command attempts and gauge readings',()=>{
 const s=stats()
 assert.equal(observed(s,16,100,0),'')
 assert.equal(s.peak,null)
 assert.equal(observed(s,14,68,100),'down')
 assert.equal(observed(s,14,68,110),'')
 assert.equal(observed(s,16,150,120),'')
 assert.equal(s.peak,68)
 observed(s,16,100,320)
 assert.equal(observed(s,15,98,3100),'up')
 assert.deepEqual([s.down,s.up,s.initial,s.peak,s.lastMs,s.dom],[1,1,68,100,3000,false])
 observed(s,14,'67%',4200);observed(s,17,null,4550)
 assert.equal(s.cleanup,1);assert.equal(s.up,1);assert.equal(s.peak,null)
 assert.equal(shiftCommand(true,true)[1].code,'ShiftRight')
 assert.equal(shiftCommand(false)[1].modifiers,0)
})
test('the playbook will not reset a held Shift',()=>{
 const lanes=[{window:'A',keys:{dom:true}},{window:'B'}]
 assert.match(next({ids:[1,2],profiles:[1,2],browser:3,snapshot:{appPid:3,lanes}}),/Shift is held/)
})
