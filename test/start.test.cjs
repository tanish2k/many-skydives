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

// Check the production entry point without opening a window or a real profile.
function enter(acquired){
 const events=[]
 const location=join('scratch','Many Skydives')
 const app={
  setName:name=>assert.equal(name,'Direct Browser'),
  enableSandbox:()=>events.push('sandbox'),
  getPath:name=>{assert.equal(name,'appData');return 'scratch'},
  setPath:(name,path)=>{
   assert.equal(name,'userData');assert.equal(path,location)
   events.push('use project profile')
  },
  requestSingleInstanceLock:()=>{events.push('check lock');return acquired},
  quit:()=>events.push('quit')
 }
 const driver={}
 const modules={
  electron:{app},
  'node:path':require('node:path'),
  'node:fs':{mkdirSync(path,opts){
   assert.equal(path,location);assert.equal(opts.mode,0o700);assert.equal(opts.recursive,true)
   events.push('private directory')
  }},
  './main.cjs':{start(native){assert.equal(native,driver);events.push('start')}}
 }
 const filename=join(__dirname,'../app',require('../app/package.json').main)
 require('node:vm').runInNewContext(readFileSync(filename,'utf8'),{
  require(name){
   if(name==='./Input.node'){events.push('load input');return driver}
   assert.ok(Object.hasOwn(modules,name),name)
   return modules[name]
  }
 },{filename})
 return events
}
test('entry point claims its own profile before loading the native input module',()=>{
 assert.deepEqual(enter(true),['sandbox','private directory','use project profile','check lock','load input','start'])
})
test('a second Direct Browser invocation exits without starting input',()=>{
 assert.deepEqual(enter(false),['sandbox','private directory','use project profile','check lock','quit'])
})
test('both public practice prompts match the fixed Accessibility helper text',()=>{
 const guide=readFileSync(join(__dirname,'../SETUP.md'),'utf8')
 const swift=readFileSync(join(__dirname,'../native/PairGate.swift'),'utf8')
 const prompts=[...guide.matchAll(/^> (Use only Direct Browser .*)$/gm)].map(m=>m[1])
 assert.equal(prompts.length,2)
 for(const prompt of prompts) assert.ok(swift.includes(JSON.stringify(prompt)))
})
