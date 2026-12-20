'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {TOP,DEMO_TOP,SITE_LIMIT,Gesture,canOpen,validTargets,tabHit,tabShortcut}=require('../app/tab-actions.cjs')
const {START,isStart,allowed}=require('../app/typing.cjs')
const {resolve}=require('../app/pairing.cjs')

test('a popup needs one fresh gesture and a new web destination',()=>{
 const g=new Gesture()
 assert.equal(g.take(0),false)
 g.arm(200);assert.ok(g.take(201));assert.ok(!g.take(202))
 g.arm(220);assert.ok(!g.take(5221))
 g.arm(6000);g.clear();assert.ok(!g.take(6001))
 for(const disposition of ['foreground-tab','background-tab','new-window','default']){
   for(const url of ['https://example.invalid/flight','about:blank'])assert.ok(canOpen({url,disposition}))
   for(const url of ['file:///tmp/test','http://example.org','data:,x','blob:https://example.org/a','https://a:b@example.org/',START[0],'about:blank#f','javascript:void(0)'])
     assert.ok(!canOpen({url,disposition}))
 }
 assert.ok(!canOpen({url:'https://example.org',disposition:'other'}))
})
test('the local start editor is scoped to its window',()=>{
 for(const i of [0,1]){
   assert.ok(allowed(START[i],i)&&isStart(START[i],i))
   for(const url of [START[1-i],START[i]+'?a',START[i]+'/'])assert.ok(!allowed(url,i))
 }
})
test('tab controls accept only current, visible, local controls',()=>{
 const valid=['select-tab',7,13,4,180,36]
 const check=(buttons,current=9)=>validTargets({current,buttons},600,9,[7,9])
 assert.deepEqual(check([valid]),[valid])
 assert.deepEqual(check([valid],7),[])
 for(const row of [['go',7,10,4,180,36],['close-tab',11,10,4,180,36],
  ['new-tab',9,10,4,180,36],['new-tab',0,10,4,180,TOP+1],['close-tab',7,-1,4,8,36],
  ['select-tab',9,10,4,550,36],['new-tab',0,10,4,NaN,36],['next-tab',0,580,4,610,36]]){
    assert.deepEqual(check([row]),[])
 }
 assert.deepEqual(check(Array(SITE_LIMIT*2+7).fill(valid)),[])
})
test('a Skydive tab press is assigned by PID even when addressed to the opposite strip',()=>{
 const lanes=[{targets:[['new-tab',0,10,4,50,33]]},{targets:[['select-tab',19,10,4,50,33]]}]
 const sample=[0,42,1,0,0,2,0,1,0,0,-1,11,19-TOP,12,17-TOP,1]
 const hit=tabHit(sample,lanes)
 assert.deepEqual(hit,{lane:1,action:'select-tab',id:19})
 sample[10]=hit.lane
 assert.ok(resolve(sample,[42,72],false,false,true).wrong)
 assert.ok(!resolve(sample,[42,72],true,false,true).wrong)
 assert.equal(tabHit(sample,lanes),null)
 sample[10]=-1
 for(const kind of [2,3,4,5,6,9,13,14]){sample[2]=kind;assert.equal(tabHit(sample,lanes),null)}
})
test('demo tab targets follow the short title bar and ignore hidden controls',()=>{
 const tab=['select-tab',10,45,4,180,36],junk=['reload',0,50,5,80,31],tall=['select-tab',10,50,15,130,45]
 const message={current:10,buttons:[tab,junk,tall]}
 const targets=validTargets(message,590,10,[10],DEMO_TOP)
 assert.deepEqual(targets,[tab])
 assert.deepEqual(validTargets(message,590,10,[10],TOP),[tab,junk,tall])
 const lanes=[{top:DEMO_TOP,targets},{top:DEMO_TOP,targets}]
 const sample=[0,42,1,0,0,2,0,1,0,0,-1,100,21-DEMO_TOP,400,0,0]
 assert.deepEqual(tabHit(sample,lanes),{lane:0,action:'select-tab',id:10})
 sample[12]=21-TOP
 assert.equal(tabHit(sample,lanes),null)
})
test('only explicit tab commands can use the local shortcut path',()=>{
 const keys=[18,19,20,21,23,22,26,28,25],ids=Array.from({length:12},(_,i)=>i+20)
 for(const [i,code] of keys.entries()){
   assert.deepEqual(tabShortcut(code,4,ids),['select-tab',i===8?31:20+i])
   assert.equal(tabShortcut(code,0,ids),null)
 }
 assert.deepEqual(tabShortcut(17,4,ids),['new-tab'])
 assert.deepEqual(tabShortcut(13,4,ids),['close-tab'])
 assert.deepEqual(tabShortcut(48,2,ids),['next-tab'])
 assert.deepEqual(tabShortcut(48,10,ids),['prev-tab'])
 for(const pair of [[17,12],[13,12],[0,4],[9,4],[48,8],[48,0],[20,4]])assert.equal(tabShortcut(...pair,[6,9]),null)
})
