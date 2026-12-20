'use strict'
// Read-only. Keep a delivery command, a trusted key in the page, and a change
// to the breath gauge separate. None of those alone establishes all three.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
function report(records,run,all=false){
 const start=records.find(r=>r.name==='started')
 const events=all?records:records.slice(records.findLastIndex(r=>r.name==='reset')+1)
 const windows=['A','B'].map(id=>({id,focus:[],keys:[],toolbar:0,blocked:0,protected:0,unconfirmed:0,mouseStages:0,touchStages:0}))
 const work=windows.map(()=>({tap:null,next:null,current:null,target:null,touch:false,early:null}))
 const gains=events.filter(r=>r.name==='window-focus').map(r=>({at:r.ms,id:r.id}))
 const focusChanges=events.filter(r=>r.name==='document-focus').map(r=>({at:r.ms,id:r.id,active:r.active}))
 const tracksFocus=records.some(r=>r.name==='document-focus')
 const range=(a,b)=>gains.filter(g=>g.at>=a&&g.at<=b)
 for(const r of events){
   if(r.name==='page-ready'&&work[r.side]){
     const w=work[r.side]
     w.tap=null;w.current=null;w.target=null;w.early=null
     if(w.next){windows[r.side].unconfirmed++;w.next=null}
   }
   const i=['A','B'].indexOf(r.id)
   if(i<0)continue
   const w=windows[i],t=work[i]
   switch(r.name){
    case 'scene-focus':w.focus.push({ms:r.ms,from:r.from,to:r.to});break
    case 'scene-target':w.focus.push({ms:r.ms,native:r.focus,document:r.documentFocus});break
    case 'shift-protected':w.protected++;break
    case 'toolbar-shift':w.toolbar++;break
    case 'instrument':
     if(r.code===11||r.code===12)t.touch=r.code===11
     if(r.code===1){
       w[t.touch?'touchStages':'mouseStages']++
       t.target=t.touch?'touch':'mouse'
     }
     if(r.code===3&&t.target)t.tap={source:t.target,ms:r.ms}
     if([3,4,5,7,8,9,10].includes(r.code))t.target=null
     break
    case 'shift-input':
     if(!r.accepted)w.blocked++
     else if(t.next&&['right','left'].includes(t.next.source)){
       t.next.receiver=r.receiver
       if(Number.isInteger(r.pid))t.next.pid=r.pid
     }
     break
    case 'shift-send':
     if(r.down){
       if(t.next)w.unconfirmed++
       t.next={source:r.source,ms:r.ms}
     }else{
       if(t.next){w.unconfirmed++;t.next=null}
       if(t.current)t.current.releaseReason=r.source
       else if(t.early){t.early.earlyReleaseMs=r.ms-t.early.end;t.early=null}
     }
     break
    case 'shift-page':
     if(r.type==='down'){
       const pending=t.next
       const key={
         at:r.ms,source:pending?.source||'focused (sender unknown)',focus:r.focus,
         documentFocus:r.documentFocus,activated:r.activated,pid:pending?.pid,
         lastCompletedStageTap:t.tap?.source||null,
         afterTapMs:t.tap?r.ms-t.tap.ms:null,initial:r.initial,peak:r.peak,
         released:false
       }
       if(pending?.receiver){
         key.receiver=pending.receiver
         key.redirected=pending.receiver!=='unknown'&&pending.receiver!==r.id
       }
       w.keys.push(key)
       t.current=key;t.next=null
     }else if(t.current){
       const key=t.current
       key.peak=r.peak;key.durationMs=r.msHeld;key.end=r.ms
       key.released=r.type==='up'
       key.finalFocus=r.focus
       if(tracksFocus)key.windowGains=range(key.at,key.end)
       if(key.released&&!key.releaseReason&&key.source!=='focused (sender unknown)')t.early=key
       key.roseToFull=Number.isFinite(key.initial)&&key.initial<100&&key.peak===100
       t.current=null
     }
     break
   }
 }
 for(let i=0;i<2;i++)if(work[i].next)windows[i].unconfirmed++
 const overlaps=[]
 for(const a of windows[0].keys)for(const b of windows[1].keys){
   if(!a.released||!b.released)continue
   const durationMs=Math.min(a.end,b.end)-Math.max(a.at,b.at)
   if(durationMs>0)overlaps.push({durationMs,firstUp:a.end===b.end?'together':a.end<b.end?'A':'B',
     continuedMs:Math.abs(a.end-b.end),sources:[a.source,b.source],peaks:[a.peak,b.peak],
     distinctSkydive:!!a.pid&&!!b.pid&&a.pid!==b.pid,
     windowGains:tracksFocus?range(Math.min(a.at,b.at),Math.max(a.end,b.end)):undefined})
 }
 return {run,version:start?.version,windows,overlaps,documentFocus:focusChanges,windowGains:gains}
}
function describe(data){
 const seconds=ms=>(ms/1000).toFixed(3)+' s'
 const pct=n=>Number.isFinite(n)?n+'%':'unknown'
 const lines=['Direct Browser '+(data.version||'')+'  ·  VĀYU Shift']
 for(const w of data.windows){
   const delivered=w.keys.filter(k=>k.pid)
   const last=delivered.at(-1)
   const normal=delivered.filter(k=>k.released&&k.releaseReason==='released')
   const status=last?(last.released?seconds(last.durationMs):'no confirmed release')+'  ·  '+pct(last.initial)+' → '+pct(last.peak):'waiting for a paired Shift hold'
   lines.push(w.id+'  ·  '+normal.length+'/'+delivered.length+' normal releases  ·  '+status)
   if(w.blocked||w.unconfirmed)lines.push('     '+w.blocked+' blocked  ·  '+w.unconfirmed+' commands without page confirmation')
 }
 const overlaps=data.overlaps.filter(x=>x.distinctSkydive)
 if(!overlaps.length)lines.push('No completed overlap from two identified Skydive senders in this sample.')
 else{
   const best=overlaps.reduce((a,b)=>a.durationMs>b.durationMs?a:b)
   lines.push('Longest two-session overlap  ·  '+seconds(best.durationMs)+'  ·  peaks '+best.peaks.map(pct).join(' and '))
   if(best.windowGains)lines.push('Browser focus gains from first down to final up  ·  '+best.windowGains.length)
   lines.push('Completed overlaps  ·  '+overlaps.length+'  ·  first to release in each  '+overlaps.map(x=>x.firstUp).join(', '))
 }
 return lines.join('\n')
}
module.exports={report,describe}
if(require.main===module){
 const root=path.join(os.homedir(),'Library/Application Support/Many Skydives')
 const id=process.argv.slice(2).find(s=>!s.startsWith('--'))||JSON.parse(fs.readFileSync(path.join(root,'latest.json'),'utf8')).run
 if(!/^\d+$/.test(String(id)))throw Error('Expected a numeric run ID')
 const data=fs.readFileSync(path.join(root,'session-'+id+'.jsonl'),'utf8')
 const entries=data.split('\n').filter(Boolean).map(line=>JSON.parse(line))
 const result=report(entries,+id,process.argv.includes('--all'))
 console.log(process.argv.includes('--summary')?describe(result):JSON.stringify(result,null,2))
}
