'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const {ready}=require('../scripts/start.cjs')

function fixture(){
 return {ids:[100,200],profiles:[100,200],browser:300,
  snapshot:{appPid:300,paired:true,awaiting:true,
   lanes:['A','B'].map((window,i)=>({window,pid:i?100:200,ready:true,open:true,fault:''}))}}
}
test('startup checks the current app, the two active pages and both senders',()=>{
 assert.ok(ready(fixture()))
 for(const edit of [
   x=>x.ids.push(42),x=>x.profiles[1]=100,x=>x.profiles[0]=0,
   x=>x.browser=10,x=>x.snapshot.paired=false,x=>x.snapshot.lanes.reverse(),
   x=>x.snapshot.lanes[1].pid=200,x=>x.snapshot.lanes[0].ready=false,
   x=>x.snapshot.lanes[0].fault='stopped',x=>x.snapshot.lanes[0].open=false,
   x=>x.snapshot=null
 ]){
   const x=fixture();edit(x)
   assert.ok(!ready(x))
 }
})
test('the setup skill is identical for Codex and Claude Code',()=>{
 const skill=name=>readFileSync(join(__dirname,'..',name,'skills/many-skydives/SKILL.md'),'utf8')
 assert.equal(skill('.agents'),skill('.claude'))
})
test('the packaged browser has the release version and starts on local forms',()=>{
 assert.equal(require('../package.json').version,require('../app/package.json').version)
 assert.match(readFileSync(join(__dirname,'../app/main.cjs'),'utf8'),/l\.tabs\.open\(LAB\[id\]\)/)
})
