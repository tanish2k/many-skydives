'use strict'
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const {homedir}=require('node:os')
const {join}=require('node:path')
const exec=promisify(execFile)
const home=homedir()
const apps=new Set([
  join(home,'.codex/skydive/Skydive.app/Contents/MacOS/Skydive'),
  '/Applications/ChatGPT.app/Contents/Resources/Skydive.app/Contents/MacOS/Skydive'
])
const stores=[
  join(home,'Library/Application Support/com.openai.sky.dive')+'/',
  join(home,'Library/Application Support/Skydive 2 Profile/Library/Application Support/com.openai.sky.dive')+'/'
]
// Only compare the two known locations. Never open or return the database,
// user folder, process environment, messages, or credentials.
function profile(report){
  const files=report.split('\n').filter(x=>x.startsWith('n/')&&x.endsWith('/primary.sqlite3'))
  if(files.length===0)return -1
  return stores.findIndex(path=>files.every(f=>f.startsWith('n'+path)))
}
async function read(file,args){
  const {stdout}=await exec(file,args,{timeout:2500,maxBuffer:2*1024*1024,env:{PATH:'/usr/bin:/bin:/usr/sbin'}})
  return stdout.trim()
}
async function ids(){
  try{return (await read('/usr/bin/pgrep',['-u',String(process.getuid()),'-x','Skydive'])).split(/\s+/).map(Number).filter(p=>Number.isInteger(p)&&p>1)}
  catch(error){ if(error.code===1)return [];throw error }
}
async function identify(pid){
  if(!Number.isSafeInteger(pid)||pid<2)return -1
  const actual=await read('/bin/ps',['-ww','-p',String(pid),'-o','comm='])
  if(!apps.has(actual))return -1
  const signed='=anchor apple generic and identifier "com.openai.sky.dive" and certificate leaf[subject.OU] = "2DC432GLL2"'
  await read('/usr/bin/codesign',['--verify','--strict','--test-requirement='+signed,actual])
  const data=await read('/usr/sbin/lsof',['-nP','-a','-p',String(pid),'-Fn'])
  return profile(data)
}
function unique(entries){
  return [0,1].map(i=>{
    const only=entries.filter(x=>x[0]===i)
    return only.length===1?only[0][1]:0
  })
}
// During a launch or an update there may be ambiguous or changing profiles.
// Do not guess which of three processes owns an input or keep half a pair.
function unambiguous(entries){
  const ids=unique(entries)
  if(entries.length>2||entries.some(([i,p])=>!(p>1)||ids[i]!==p)||
     (ids[0]&&ids[0]===ids[1]))return [0,0]
  return ids
}
async function mapped(pids) {
  if(pids.length>2)return [0,0]
  return unambiguous(await Promise.all(pids.map(async p=>[await identify(p).catch(()=>-1),p])))
}
module.exports={ids,mapped,unique,unambiguous,profile,stores}
