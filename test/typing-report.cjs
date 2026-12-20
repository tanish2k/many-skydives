'use strict'
// Read just the practice-form counters. An AppKit key is evidence of a command,
// not evidence that the intended HTML input changed. Check both and the Tab.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {interval}=require('../app/typing.cjs')
function report(s,records){
 if(!s?.testPair||s.lanes?.map(l=>l.window).join('')!=='AB')throw Error('Open the typing test in both Direct Browser windows.')
 const events=records.slice(records.findLastIndex(e=>e.name==='typing-start')+1)
 const inputs=events.filter(e=>e.name==='typing-input')
 const pages=events.filter(e=>e.name==='typing-page')
 const start=events.find(e=>e.name==='down')?.ms??inputs[0]?.ms
 const end=pages.at(-1)?.ms
 const gains=events.filter(e=>e.name==='window-focus'&&e.ms>=start&&e.ms<=end)
 const windows=s.lanes.map((l,i)=>{
   const t=l.typing,side=e=>e.id===l.window
   const actions=inputs.filter(side),delivered=pages.filter(side)
   const changes=delivered.filter(e=>e.edit)
   const downs=events.filter(e=>side(e)&&e.name==='down')
   const count=i?18:16
   const byOwner=l.pid>1&&actions.length>0&&actions.every(e=>e.pid===l.pid&&e.accepted)
   const valid=byOwner&&l.ready&&l.open&&!l.fault&&!l.missed&&!l.held&&
     downs.length===1&&downs[0].pid===l.pid&&t.lab&&t.exact===2&&!t.crossed&&t.failures===0&&t.blocked===0&&
     actions.length===count+1&&actions.length===t.received&&t.strokes===t.received&&
     t.changes===count&&changes.length===count&&t.tab===1&&delivered.length===count+1&&
     delivered.every(e=>!e.crossed)&&delivered.at(-1)?.exact===2&&
     actions.filter(e=>e.mode==='edit').length===1&&actions.filter(e=>e.mode==='text').length===count
   return {side:l.window,pid:l.pid,profile:(i===1)!==s.reversed?'Skydive 2':'Original',
    valid,actions:actions.length,edits:changes.length,tabs:t.tab,matched:t.exact,blocked:t.blocked,
    clipboard:t.clipboard,failures:t.failures,otherWindow:actions.filter(e=>e.receiver===(i?'A':'B')).length,
    recipients:[...new Set(actions.map(e=>e.receiver))],macFocus:[...new Set(actions.map(e=>e.focus))],
    firstChange:changes[0]?.ms??null,lastChange:changes.at(-1)?.ms??null}
 })
 const edits=pages.filter(e=>e.edit)
 const switches=edits.filter((e,i)=>i&&e.id!==edits[i-1].id)
 const nearest=switches.length?Math.min(...edits.slice(1).flatMap((e,i)=>e.id!==edits[i].id?[e.ms-edits[i].ms]:[])):null
 const shared=interval(...windows)
 const diagnostics=windows.every(w=>w.valid)&&s.paired&&!s.awaiting&&windows[0].pid!==windows[1].pid
 return {version:s.version,run:s.run,startedMs:start??null,completedMs:end??null,windows,
   editSpanOverlapMs:shared,editSideChanges:switches.length,nearestOppositeEditMs:nearest,
   macWindowGains:gains.length,passed:diagnostics&&shared>0&&switches.length>=2&&gains.length===0}
}
function read(file){
 const raw=fs.readFileSync(file,'utf8')
 return raw.split('\n').filter(Boolean).map(row=>JSON.parse(row))
}
function saved(stem){
 return report(JSON.parse(fs.readFileSync(stem+'-snapshot.json','utf8')),read(stem+'.jsonl'))
}
function describe(r){
 return [r.passed?'PASS · Independent, interleaved typing':'Unconfirmed · Check the counts and wait for both forms',
   ...r.windows.map(w=>w.side+' · '+w.profile+' ('+w.pid+') · '+w.matched+'/2 fields · '+w.edits+' edits · '+w.tabs+' Tab · '+w.actions+' keys · '+w.blocked+' blocked · '+w.otherWindow+' redirected'),
   'First-to-last edit overlap '+(r.editSpanOverlapMs/1000).toFixed(3)+' s including pauses · '+r.editSideChanges+' switches between editing sides · '+r.macWindowGains+' window focus gains.'].join('\n')
}
module.exports={report,read,saved,describe}
if(require.main===module)(async()=>{
 const live=await require('./preflight.cjs').inspect()
 const s=live.snapshot
 if(!s||s.appPid!==live.browser||!s.lanes.every(l=>l.pid&&live.profiles.includes(l.pid)))throw Error('No live browser with both verified controllers.')
 const file=path.join(os.homedir(),'Library/Application Support/Many Skydives','session-'+s.run+'.jsonl')
 const r=report(s,read(file))
 console.log(process.argv.includes('--json')?JSON.stringify(r,null,2):describe(r))
 if(!r.passed)process.exitCode=1
})().catch(e=>{console.error(e.message);process.exitCode=2})
