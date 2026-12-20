'use strict'
// Read only. Compare the two expected profile locations with the browser's
// current process and counters. No window control or Skydive message access.
const owners = require('../app/owners.cjs')
const {execFileSync} = require('node:child_process')
const {readFileSync} = require('node:fs')
const {homedir} = require('node:os')
const {join,resolve} = require('node:path')
const browserPath = resolve(__dirname,'../build/Direct Browser.app/Contents/MacOS/DirectBrowser')
const moverPath = resolve(__dirname,'../build/Skydive Panel Mover.app/Contents/MacOS/Skydive Panel Mover')
const pairPath = resolve(__dirname,'../build/Skydive Pair Test.app/Contents/MacOS/Skydive Pair Test')
function next({ids,profiles,browser,snapshot:s}) {
  const [one,two] = profiles
  if (!ids.length) return 'Open the managed Skydive first. Wait for its Control computer field.'
  if (ids.length>2 || ids.some(p=>!profiles.includes(p)) || (one && one===two))
    return 'Wait for startup. A process is unrecognized or a profile is duplicated. Do not start another copy.'
  if (!one) return 'Only the second profile is recognized. Open the managed original, then check again.'
  if (!two) return 'Original verified. Open Skydive 2 Launcher once and wait for its separate profile.'
  if (!browser) return 'Both profiles verified. Open Direct Browser once for the two windows.'
  if (!s || s.appPid!==browser || !Array.isArray(s.lanes) || s.lanes.length!==2 || s.lanes.map(l=>l.window).join('')!=='AB')
    return 'Wait for this Direct Browser process to publish its own status. Ignore old readings.'
  if (s.lanes.some(l=>l.keys?.held || l.keys?.dom)) return 'Shift is held. Release it before resetting.'
  if (s.lanes.some(l=>l.keys?.playHeld)) return 'Instrument keys are held. Release them before resetting.'
  if (s.lanes.some(l=>l.held || l.web?.held)) return 'A pointer is down. Finish or stop the active run before resetting.'
  if (s.lanes.some(l=>!l.open)) return 'In Direct Browser, choose File → Open both windows.'
  if (!s.paired || s.lanes[0].pid===s.lanes[1].pid || !s.lanes.every(l=>profiles.includes(l.pid) && l.pid))
    return 'Choose Pointers → Check Skydive sessions. Wait for two distinct assignments.'
  if (s.dragCheck?.length===2) {
    const rows=s.dragCheck
    const outside=rows.flatMap((r,i)=>r.outside>0?['AB'[i]+' '+r.outside+' of '+r.raw+' outside']:[])
    if (outside.length)
      return 'Input left its assigned page · '+outside.join(' · ')+'. Each side shows its latest stroke. A clean page path cannot verify cursor isolation.'
    if (rows.some(r=>r.wide>0)) return 'Incoming drags moved more than 32 pixels sideways from the press. Check each side before repeating.'
    if (rows.every(r=>r.status==='Guides matched')&&rows[0].overlap>=500&&rows[0].streak>0)
      return 'Filtered page paths followed the guides · '+(rows[0].overlap/1000).toFixed(2)+' s together. Cursor isolation is unverified.'
    if (rows.some(r=>r.extra)) return 'A page saw movement outside the dispatched path. Check Pointers → Protect mouse drags.'
    if (rows.some(r=>r.plain&&!r.raw&&!r.sent)) return 'Only unpressed moves arrived on one side. Compare with Pointers → Protect mouse drags off on the local pads.'
    if (rows.some(r=>r.deviation>0))
      return rows.flatMap((r,i)=>r.deviation>0?['AB'[i]+' left the guide on '+r.deviation+' move'+(r.deviation===1?'':'s')]:[]).join(' · ')+'. No unmatched page moves. Check the input path before changing focus.'
    if (rows.some(r=>r.status==='Solo complete')&&rows.every(r=>['Solo complete','Guides matched'].includes(r.status))&&rows[0].best>0&&rows[0].streak===0)
      return 'A solo drag reset the streak. Earlier best streak '+rows[0].best+'. The two readouts can describe different attempts.'
    if (rows.some(r=>r.status!=='Ready'))return rows.map((r,i)=>'AB'[i]+' '+r.status).join(' · ')+'. These are page-level results only.'
    if (s.coverage?.some(mask=>!(mask&1))) return 'Uncover the two drag tests. Check both Start and Finish dots.'
    return 'Both drag tests ready. These measure page paths after filtering. They cannot establish cursor isolation.'
  }
  if (s.testPair) {
    if (s.lanes.some(l=>!l.ready||l.fault||!l.typing?.enabled)) return 'Wait for both practice pages, or reopen File → Open typing test in both windows.'
    if (s.lanes.some(l=>l.typing.received||l.typing.changes||l.counts?.downs))
      return 'Practice input detected. Use node test/typing-report.cjs to verify both senders, form matches and timing.'
    if (s.coverage?.some(mask=>!(mask&1))) return 'Uncover both practice pages or temporarily keep the browsers in front.'
    return 'Typing test ready. Use the two practice prompts in SETUP.md or the optional Skydive Typing Test.'
  }
  if(s.lanes.some(l=>l.ready&&!l.site&&l.typing?.enabled))
    return 'Page typing is enabled. Each Skydive should click a field in its assigned page first.'
  if(s.lanes.every(l=>l.ready&&!l.fault)&&s.lanes.some(l=>!l.site))
    return 'Browser pages ready. Stay in the assigned window. Use the Tab menu for typing on one page or across that window.'
  if (s.lanes.some(l=>!l.ready || !l.site || !l.touch || l.fault))
    return 'Wait for both public VĀYU pages to finish loading in Play. Reload a failed page.'
  const tap = s.lanes.filter(l=>!l.activated).map(l=>l.window)
  if (tap.length) return 'Tap the open instrument scene once in '+tap.join(' and ')+'. Each assigned Skydive can tap and release its arrow.'
  if (s.lanes.some(l=>l.counts?.downs)) return 'Previous run detected. Save the result before Reset. Return arrows to start for a new test.'
  if (s.lanes.some(l=>l.web?.presses)) return 'Clear the warm-up taps with Reset in either browser window.'
  const covered=s.lanes.filter((_,i)=>!(s.coverage?.[i] & 1)).map(l=>l.window)
  if (covered.length) return 'Uncover the starting arrow in '+covered.join(' and ')+'. Try Window → Keep browsers in front.'
  return 'Browser ready. Follow SETUP.md for VĀYU. For the optional Skydive Pair Test, check both fields and their focus before staging.'
}
function runningApps(raw) {
  const paths = {browser:browserPath,mover:moverPath,pair:pairPath}
  const rows=raw.split('\n').map(x=>x.trim().match(/^(\d+)\s+(.+)$/)).filter(Boolean)
  return Object.fromEntries(Object.entries(paths).map(([name,expected])=>{
    const matches=rows.filter(m=>m[2]===expected && Number(m[1])>1)
    return [name,matches.length===1 ? Number(matches[0][1]) : 0]
  }))
}
function processes() {
  const raw=execFileSync('/bin/ps',['-xww','-o','pid=,comm='],{encoding:'utf8',timeout:3000,maxBuffer:4*1024*1024})
  return runningApps(raw)
}
async function inspect() {
  const ids=await owners.ids()
  const profiles=await owners.mapped(ids)
  const {browser,mover,pair}=processes()
  let snapshot=null
  if (browser) {
    try {
      snapshot=JSON.parse(readFileSync(join(homedir(),'Library/Application Support/Many Skydives/latest.json'),'utf8'))
    } catch { /* Startup can precede the initial status file. */ }
  }
  return {ids,profiles,browser,mover,pair,snapshot}
}
module.exports={next,inspect,runningApps}
if (require.main===module) {
  inspect().then(state=>{
    console.log('Original', state.profiles[0]||'—','   Skydive 2',state.profiles[1]||'—','   Direct Browser',state.browser||'—')
    console.log('Panel Mover',state.mover||'—','   Pair Test',state.pair||'—','   (optional helpers)')
    console.log(next(state))
    const s=state.snapshot
    if(s?.appPid!==state.browser||!state.browser||!s.lanes)return
    if(Array.isArray(s.dragCheck)){
      for(const [i,row] of s.dragCheck.entries()){
        console.log('AB'[i],row.raw,'drags in,',row.outside,'outside,',row.wide,'wide ·',row.sent,'sent,',row.seen,'seen,',row.extra,'extra · page status',row.status)
      }
    }
    if(s.lanes.every(l=>l.site)&&Number.isFinite(s.duetMs)){
      console.log('VĀYU audio together, including keyboard play', (s.duetMs/1000).toFixed(2)+' s total ·',(s.longestDuetMs/1000).toFixed(2)+' s longest')
    }
  }).catch(()=>{console.error('Unable to verify the running profiles. Do not launch duplicate copies.');process.exitCode=1})
}
