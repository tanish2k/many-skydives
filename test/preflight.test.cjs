'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {next,runningApps}=require('./preflight.cjs')
const {homedir}=require('node:os')
const {join,resolve}=require('node:path')
test('recognize the two helper paths without treating either as a Skydive session',()=>{
  const mover=resolve(__dirname,'../build/Skydive Panel Mover.app/Contents/MacOS/Skydive Panel Mover')
  const pair=resolve(__dirname,'../build/Skydive Pair Test.app/Contents/MacOS/Skydive Pair Test')
  const browser=resolve(__dirname,'../build/Direct Browser.app/Contents/MacOS/DirectBrowser')
  const output=['  119 '+mover,'120 '+pair,'212 '+browser,'333 /tmp/Skydive Panel Mover'].join('\n')
  assert.deepEqual(runningApps(output),{browser:212,mover:119,pair:120})
  assert.equal(runningApps(output+'\n400 '+mover).mover,0)
  assert.deepEqual(runningApps(''),{browser:0,mover:0,pair:0})
})
const ready=()=>({
  ids:[10,20],profiles:[10,20],browser:30,
  snapshot:{appPid:30,paired:true,coverage:[7,7],lanes:['A','B'].map((window,i)=>({
    window,pid:[10,20][i],open:true,ready:true,activated:true,site:true,touch:true,
    counts:{downs:0},web:{held:false,presses:0},held:false
  }))}
})
test('startup order follows verified profiles even if the second launcher quit',()=>{
  const state=ready()
  assert.match(next({...state,ids:[],profiles:[0,0],browser:0}),/managed Skydive first/)
  assert.match(next({...state,ids:[10],profiles:[10,0],browser:0}),/Skydive 2 Launcher once/)
  assert.match(next({...state,ids:[20],profiles:[0,20],browser:0}),/Only the second/)
  assert.match(next({...state,browser:0}),/Open Direct Browser once/)
  assert.match(next(state),/check both fields and their focus/i)
})
test('unknown, duplicate and stale processes never pass preflight',()=>{
  const state=ready()
  assert.match(next({...state,ids:[10,20,40]}),/unrecognized/)
  assert.match(next({...state,profiles:[10,0]}),/unrecognized/)
  assert.match(next({...state,profiles:[10,10]}),/unrecognized/)
  assert.match(next({...state,browser:999}),/Ignore old readings/)
  state.snapshot.lanes[0].pid=20
  assert.match(next(state),/Check Skydive sessions/)
  state.snapshot.lanes[1].pid=10
  assert.match(next(state),/Browser ready/)
})
test('ordinary browsing does not ask for VĀYU to load',()=>{
  const s=ready()
  s.snapshot.lanes[0].site=false
  assert.match(next(s),/Browser pages ready/)
  s.snapshot.lanes[0].typing={enabled:true}
  assert.match(next(s),/Page typing is enabled/)
})
test('local drag practice is distinct from website typing and requires evidence for a clean pair',()=>{
  const s=ready()
  s.snapshot.dragCheck=[0,1].map(()=>({status:'Ready'}))
  assert.match(next(s),/Both drag tests ready/)
  s.snapshot.dragCheck[0].plain=5
  assert.match(next(s),/Only unpressed/)
  s.snapshot.dragCheck[0].extra=1
  assert.match(next(s),/outside the dispatched/)
  s.snapshot.dragCheck=[0,1].map(()=>({status:'Guides matched',overlap:1050,streak:3}))
  assert.match(next(s),/1.05 s together/)
  assert.match(next(s),/isolation is unverified/)
  s.snapshot.dragCheck[0].wide=2
  assert.match(next(s),/32 pixels sideways/)
  s.snapshot.dragCheck[0].raw=160
  s.snapshot.dragCheck[0].outside=79
  s.snapshot.dragCheck[1].raw=162
  s.snapshot.dragCheck[1].outside=80
  assert.match(next(s),/left its assigned page.*79 of 160 outside.*80 of 162 outside/)
  s.snapshot.dragCheck=[{status:'Guides matched',streak:0,best:1},{status:'Solo complete',streak:0,best:1}]
  assert.match(next(s),/solo drag reset.*Earlier best streak 1/)
  s.snapshot.dragCheck[1]={status:'Left the line',deviation:1}
  assert.match(next(s),/B left the guide on 1 move\./)
  s.snapshot.dragCheck[0].extra=1
  assert.match(next(s),/outside the dispatched/)
})
test('warm-up, blocked targets and an active hold have different remedies',()=>{
  const s=ready()
  const b=s.snapshot.lanes[1]
  b.activated=false
  assert.match(next(s),/scene once in B/)
  b.activated=true
  b.web.presses=1
  assert.match(next(s),/warm-up taps/)
  b.web.presses=0
  s.snapshot.coverage=[7,6]
  assert.match(next(s),/Uncover the starting arrow in B/)
  b.counts.downs=1
  assert.match(next(s),/Previous run/)
  b.web.held=true
  assert.match(next(s),/pointer is down/)
  b.web.held=false;b.open=false
  assert.match(next(s),/Open both windows/)
})
