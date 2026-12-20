'use strict'
// User-invoked live startup. Never send a prompt or close a window.
const {execFileSync}=require('node:child_process')
const {resolve}=require('node:path')
const {setTimeout:delay}=require('node:timers/promises')
const {inspect,next}=require('../test/preflight.cjs')
const browser=resolve(__dirname,'../build/Direct Browser.app')
const launcher=resolve(__dirname,'../build/Skydive 2 Launcher.app/Contents/MacOS/Skydive2Launcher')

function ready({ids,profiles,browser,snapshot:s}){
  return ids.length===2 && profiles.length===2 &&
    profiles.every(p=>p>1&&ids.includes(p)) && new Set(profiles).size===2 &&
    browser>1 && s?.appPid===browser && s.paired && s.lanes?.length===2 &&
    s.lanes.every((l,i)=>l.window==='AB'[i]&&l.open&&l.ready&&!l.fault&&profiles.includes(l.pid)) &&
    s.lanes[0].pid!==s.lanes[1].pid
}
async function start(){
  execFileSync(launcher,['--pair'],{stdio:'inherit'})
  const first=await inspect()
  if(!first.browser)execFileSync('/usr/bin/open',[browser],{stdio:'inherit'})
  const until=Date.now()+25000
  let state=first
  while(!ready(state)&&Date.now()<until){
    await delay(700)
    state=await inspect()
  }
  console.log(next(state))
  if(!ready(state))throw Error('Could not verify both windows and profiles. Run make status. No window was closed or reset.')
  console.log(state.snapshot.awaiting?
    'Ready to pair. The first valid Skydive press chooses A or B.':'Both senders are paired. Existing tabs were retained.')
}
module.exports={ready}
if(require.main===module)start().catch(e=>{console.error(e.message);process.exitCode=1})
