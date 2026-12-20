'use strict'
// The two instances never share coordinates, timers, button state, or queues.
// Input times are monotonic milliseconds. The map indexes actual process IDs.
const {performance}=require('node:perf_hooks')
function fresh(){return {downs:0,ups:0,moves:0,projected:0,hovers:0,outs:0,conflicts:0,wheels:0,lastMs:0,reason:'',timeouts:0,ignoredMoves:0}}
const kinds=['','press','drag','release','move','wheel','press','drag','release']
class Pointer {
 constructor(id,send,report=()=>{},clock=()=>performance.now()){
   this.id=id; this.send=send;this.report=report;this.clock=clock
   this.pid=0; this.ready=false; this.paused=false
   this.width=0; this.height=0; this.point=null; this.button='none'; this.queue=null
   this.count=fresh();this.smooth=true;this.started=0;this.recent=0;this.movedAt=-Infinity
   this.clicks=1;this.lastSequence=0;this.lastPress=null;this.strictDrag=false
 }
 get held(){return this.button!=='none'}
 get flags(){return this.button==='left'?1:this.button==='right'?2:0}
 valid(x,y){return x>=0&&y>=0&&x<this.width&&y<this.height&&Number.isFinite(x)&&Number.isFinite(y)}
 inside(x,y){return {x:Math.max(0,Math.min(Math.round(x),this.width-1)),y:Math.max(0,Math.min(Math.round(y),this.height-1))}}
 bind(pid){
   if(pid===this.pid)return
   this.stop('source changed')
   this.pid=pid
   this.count=fresh()
   this.point=null
   this.movedAt=-Infinity
   this.report('source',this)
 }
 resize(w,h){
   if(w===this.width&&h===this.height)return
   this.stop('resized')
   this.width=w;this.height=h
   if(this.point&&w>1&&h>1)this.point=this.inside(this.point.x,this.point.y)
 }
 standBy(){
   if(!this.point&&this.width>1&&this.height>1&&this.pid){
     this.point=this.inside(this.width*.48,this.height*.64)
     this.report('position',this)
   }
 }
 output(type,mods,details={}){
   const event={type,x:this.point.x,y:this.point.y,button:this.button,buttons:this.flags,modifiers:mods,pointerType:'mouse',...details}
   this.send(event)
 }
 finish(reason='released',mods=0){
   if(!this.held)return
   const now=this.clock()
   this.count.lastMs=now-this.started
   this.count.ups++;this.count.reason=reason
   if(reason==='idle')this.count.timeouts++
   const btn=this.button
   this.button='none'
   this.output('mouseReleased',mods,{button:btn,buttons:0,clickCount:this.clicks})
   this.movedAt=-Infinity
   this.report('up',this)
 }
 stop(reason='stopped'){
   this.queue=null
   this.finish(reason)
   this.lastPress=null
 }
 reset(){
   this.stop()
   this.count=fresh()
   this.report('cleared',this)
 }
 center(){
   if(this.held||!this.ready||!this.pid)return
   this.point=null;this.queue=null
   this.standBy()
 }
 recentMove(time){return this.held&&time-this.movedAt<=500}
 flush(){
   const q=this.queue;this.queue=null
   if(!q||q.pid!==this.pid||!this.ready||this.paused||q.held!==this.held)return
   const p=this.inside(q.x,q.y)
   this.recent=this.clock()
   if(this.point&&p.x===this.point.x&&p.y===this.point.y)return
   this.point=p
   if(this.held){this.movedAt=this.recent;this.count.moves++;if(q.projected)this.count.projected++}
   else this.count.hovers++
   this.output('mouseMoved',q.mods)
   this.report(this.held?'drag':'hover',this)
 }
 tick(t=this.clock()){
   if(this.held&&t-this.recent>=20000){this.stop('idle');return}
   if(this.queue&&((t-this.queue.at>=this.queue.delay)||(t-this.queue.since>=145)))this.flush()
 }
 accept([lane,pid,k,x,y,,mods=0,click=1,dx=0,dy=0,projected=false],t=this.clock()){
   if(!this.ready||!this.pid||pid!==this.pid||lane!==this.id||this.paused||!kinds[k])return
   this.tick(t)
   const name=kinds[k],btn=k>=6?'right':'left'
   if(name==='release'){
     if(this.button!==btn)return
     this.flush()
     this.finish('released',mods)
     return
   }
   // In mouse mode, never promote a hover or wheel to a new drag point.
   // In particular, don't let it replace a queued drag or change the up.
   // Touch instruments retain the original plain-move fallback.
   if(this.held&&this.strictDrag&&(name==='move'||name==='wheel')){
     this.count.ignoredMoves++;return
   }
   if(!this.valid(x,y)){
     this.count.outs++
     if(name==='drag'||name==='move')this.queue=null
     return
   }
   if(name==='press'){
     if(this.held){this.count.conflicts++;return}
     this.queue=null;this.button=btn
     this.point=this.inside(x,y)
     this.started=this.recent=this.clock()
     this.movedAt=-Infinity
     this.count.downs++;this.count.reason=''
     const prev=this.lastPress
     this.clicks=prev&&prev.btn===btn&&t-prev.time<490&&Math.hypot(x-prev.x,y-prev.y)<5?Math.min(3,Math.max(prev.clicks+1,click||1)):1
     this.lastPress={time:t,btn,x,y,clicks:this.clicks}
     this.output('mousePressed',mods,{clickCount:this.clicks})
     this.report('down',this)
     return
   }
   if(name==='wheel'){
     if(!Number.isFinite(dx)||!Number.isFinite(dy))return
     this.queue=null;this.point=this.inside(x,y)
     this.count.wheels++
     this.output('mouseWheel',mods,{deltaX:dx,deltaY:dy})
     this.report('wheel',this)
     return
   }
   // Keep this process's button state even when a shared macOS mouse
   // reports a plain move while our virtual contact is still down.
   if(name==='drag'&&btn!==this.button)return
   // Ignore interpolation from the other window. Resolve the end of a short
   // movement burst without assuming any particular path or musical gesture.
   const delay=this.smooth?(projected?70:46):0
   this.queue={pid,x,y,held:this.held,mods,at:t,since:this.queue?.since??t,delay,projected}
   if(!delay)this.flush()
 }
}

class Meter{
 constructor(){this.reset()}
 reset(){
   this.both=false;this.longest=0;this.signal=0;this.run=0;this.peak=0;this.total=0
   this.previous=null;this.survivor=null;this.after=0;this.wasSound=false
   this.wasMoving=false;this.stageStart=null;this.stageMs=0
   this.duet=0;this.phrase=0;this.longestPhrase=0;this.wasDuet=false
 }
 update(list,signals,t,stage=null){
   const dt=this.previous===null?0:Math.max(0,t-this.previous)
   const both=list.length===2&&list.every(p=>p.held)
   if(this.both)this.longest=Math.max(this.longest,t-this.start)
   if(both&&!this.both){this.start=t;this.survivor=null}
   const active=both&&list.every(p=>p.recentMove(t))
   if(dt<240&&active&&this.wasMoving){this.total+=dt;this.peak=Math.max(this.peak,this.run+=dt)}
   else this.run=0
   const playing=both&&stage!==null&&stage.length===2&&stage.every(Boolean)
   if(this.stageStart!==null)this.stageMs=Math.max(this.stageMs,t-this.stageStart)
   if(!playing)this.stageStart=null
   else if(this.stageStart===null)this.stageStart=t
   const audible=signals.length===2&&signals.every(Boolean)
   const sounding=(stage===null?both:playing)&&audible
   if(dt<240&&sounding&&this.wasSound)this.signal+=dt
   // Count unmuted VĀYU sound even during keyboard-only play. Retain the
   // stricter touch-only number for the existing drag regression report.
   const duet=stage!==null&&stage.length===2&&audible
   if(dt<240&&duet&&this.wasDuet){
     this.duet+=dt
     this.longestPhrase=Math.max(this.longestPhrase,this.phrase+=dt)
   }else this.phrase=0
   this.wasDuet=duet
   if(this.both&&!both&&list.some(p=>p.held)){
     const other=list.find(p=>!p.held)
     const p=list.find(p=>p.held)
     if(other.count.reason==='released')this.survivor={p,start:p.started,count:p.count.moves}
   }
   const s=this.survivor
   if(s&&s.p.started===s.start)this.after=Math.max(this.after,s.p.count.moves-s.count)
   this.previous=t;this.both=both;this.wasMoving=active;this.wasSound=sounding
 }
 data(){return {overlapMs:Math.round(this.longest),stageMs:Math.round(this.stageMs),motionMs:Math.round(this.total),longestMotionMs:Math.round(this.peak),audioMs:Math.round(this.signal),duetMs:Math.round(this.duet),longestDuetMs:Math.round(this.longestPhrase),movesAfterRelease:this.after}}
}
module.exports={Pointer,Meter}
