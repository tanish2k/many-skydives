'use strict'
// Disposable diagnostic for the two local pads only. Retain the current
// dispatch path in memory until the page acknowledges release. Only counts,
// durations and fixed status labels can leave this object through view().
const DRAG=['direct-check://drag/a','direct-check://drag/b']
const isDrag=(url,id)=>(id===0||id===1)&&url===DRAG[id]
const {performance}=require('node:perf_hooks')
const tolerance=1.25,minimum=500
class DragCheck{
 constructor(clock=()=>performance.now()){this.clock=clock;this.reset()}
 reset(){this.rows=[null,null];this.streak=0;this.best=0;this.overlap=0;this.trial=0}
 raw(i,kind,x,y,inside){
   const row=this.rows[i]
   if(!row||row.closed||row.done)return
   if(kind===4){row.plain++;return}
   if(kind!==2)return
   row.raw++
   if(!inside||!Number.isFinite(x)||!Number.isFinite(y))row.outside++
   else if(Math.abs(x-row.startX)>32)row.wide++
 }
 blocked(i){const row=this.rows[i];if(row&&!row.done)row.blocked++}
 send(i,event){
   const {type,x,y,button}=event
   if(button!=='left')return
   if(type==='mousePressed'){
     const peer=this.rows[1-i],old=this.rows[i]
     if(old&&!old.done)this.streak=0
     const r=this.rows[i]={id:++this.trial,startX:x,raw:0,plain:0,outside:0,wide:0,blocked:0,
       points:[[x,y]],sent:0,seen:0,unmatched:0,deviation:0,problem:'',next:0,
       status:'Dragging',down:null,up:null,closed:false,done:false}
     if(peer&&!peer.closed&&!peer.done&&!peer.partner){r.partner=peer.id;peer.partner=r.id;this.overlap=0}
     return
   }
   const r=this.rows[i]
   if(!r||r.closed||r.done)return
   if(type==='mouseMoved'){
     r.sent++
     if(r.points.length<2048)r.points.push([x,y])
     else r.problem='Trace too long'
   }
   if(type==='mouseReleased'){r.closed=true;r.end=[x,y];r.waiting=this.clock()}
 }
 stop(i,reason){
   const r=this.rows[i]
   if(r&&!r.done&&reason!=='released')this.finish(i,'Interrupted')
 }
 receive(i,kind,x,y,zone,pressed){
   const r=this.rows[i]
   if(!r||r.done||![x,y].every(Number.isFinite))return
   const near=p=>p&&Math.abs(x-p[0])<=tolerance&&Math.abs(y-p[1])<=tolerance
   if(kind==='cancel'){this.finish(i,'Capture lost');return}
   if(kind==='down'){
     if(r.down!==null||!near(r.points[0])){this.finish(i,'Unexpected press');return}
     r.down=this.clock();r.next=1
     if(zone!=='start')r.problem='Missed start'
     return
   }
   if(r.down===null)return
   if(kind==='move'){
     r.seen++
     if(!pressed)r.problem='Button dropped'
     if(zone==='outside')r.deviation++
     // Chromium can coalesce moves. It must never add an unsent position.
     let n=r.next
     while(n<r.points.length&&!near(r.points[n]))n++
     if(n<r.points.length)r.next=n+1
     else if(!near(r.points[r.next-1]))r.unmatched++
     return
   }
   if(kind==='up'){
     this.finish(i,r.problem||(!r.closed||!near(r.end)?'Unexpected release':
       r.unmatched?'Extra page move':r.deviation?'Left the line':zone!=='end'?'Missed finish':
       r.seen<3?'Too few moves':''))
   }
 }
 finish(i,problem){
   const r=this.rows[i],p=this.rows[1-i]
   r.done=true;r.up=this.clock();r.points=[];r.end=null;r.startX=null
   // Keep the page error and the incoming counts separate. A straight line
   // after filtering must never award credit for a stroke that crossed sides.
   if(!problem)problem=r.outside?'Input outside':r.wide?'Wide input':!r.raw?'No drag samples':''
   r.problem=problem
   if(problem)this.streak=0
   r.status=problem||'Solo complete'
   if(!p||r.partner!==p.id||p.partner!==r.id){
     this.streak=0;this.overlap=0;return
   }
   if(!p.done){if(!problem)r.status='Waiting for peer';return}
   this.overlap=this.common()
   const ok=!p.problem&&!problem&&this.overlap>=minimum
   this.streak=ok?this.streak+1:0
   this.best=Math.max(this.streak,this.best)
   for(const row of this.rows)row.status=row.problem||(ok?'Guides matched':p.problem||problem?'Check peer':'Overlap too short')
 }
 common(){
   const [a,b]=this.rows,t=this.clock()
   if(a?.down==null||b?.down==null||a.partner!==b.id||b.partner!==a.id)return 0
   return Math.max(0,Math.floor(Math.min(a.up??t,b.up??t)-Math.max(a.down,b.down)))
 }
 view(i){
   const r=this.rows[i]
   if(r&&!r.done&&r.closed&&this.clock()-r.waiting>1500)this.finish(i,'Release missing')
   return {streak:this.streak,best:this.best,overlap:this.common(),status:r?.status||'Ready',
    raw:r?.raw||0,plain:r?.plain||0,outside:r?.outside||0,wide:r?.wide||0,
    sent:r?.sent||0,seen:r?.seen||0,blocked:r?.blocked||0,
    extra:r?.unmatched||0,deviation:r?.deviation||0,failed:!!r?.problem}
 }
}
module.exports={DRAG,isDrag,DragCheck}
