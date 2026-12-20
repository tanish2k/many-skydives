'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {PlayKeys,command}=require('../app/play-keys.cjs')
const {LIMIT}=require('../app/shift.cjs')
test('the VĀYU command map covers only instrument positions and never posts text',()=>{
 const names=['KeyA','KeyJ','KeyK','KeyL','Space','ArrowLeft','ArrowRight','ArrowDown','ArrowUp',
   'Digit1','Digit2','Digit3','Digit4','Digit5','Digit6']
 const mac=[0,38,40,37,49,123,124,125,126,18,19,20,21,23,22]
 names.forEach((name,i)=>{
   const [method,p]=command(i+1,true,true)
   assert.equal(p.nativeVirtualKeyCode,mac[i])
   assert.equal(method,'Input.dispatchKeyEvent');assert.equal(p.code,name)
   assert.equal(p.modifiers,8)
   assert.equal('text' in p,false);assert.equal('unmodifiedText' in p,false)
 })
 assert.throws(()=>command(0,true,false));assert.throws(()=>command(16,true,true))
})
test('held valves and notes are local to their source and are released on stop or timeout',()=>{
 let now=0
 const calls=[[],[]]
 const [a,b]=calls.map(items=>new PlayKeys((...args)=>items.push(args),()=>now))
 a.update(1,true);a.update(1,true);b.update(1,true)
 b.update(2,true);b.update(3,true)
 assert.equal(calls[0].length,1)
 assert.ok(a.held&&b.held)
 assert.ok(b.protects({type:'keyUp',code:'KeyK'}))
 assert.ok(!a.protects({type:'keyUp',code:'KeyK'}))
 assert.ok(!b.protects({type:'keyDown',code:'KeyK'}))
 a.stop()
 assert.ok(!a.held&&b.held)
 assert.equal(calls[0].length,2)
 now=LIMIT
 b.tick()
 assert.equal(b.held,false)
 assert.equal(calls[1].length,6)
 a.update(0,true);a.update(16,true);b.update(1,false)
 assert.ok(!a.held&&!b.held)
})
test('only arrows repeat and changing another controller never changes a Shift modifier',()=>{
 const calls=[]
 const a=new PlayKeys((...args)=>calls.push(args))
 a.update(6,true);a.update(6,true);a.update(6,false)
 assert.deepEqual(calls,[[6,true,false],[6,true,true],[6,false,false]])
 assert.equal(command(1,true,true)[1].modifiers,8)
 assert.equal(command(1,true,false)[1].modifiers,0)
})
