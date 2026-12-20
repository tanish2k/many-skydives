'use strict'
// Only Shift. These commands go directly to one instrument renderer.
const {performance}=require('node:perf_hooks')
const LIMIT=20000
// After a tagged down the matched up is dispatched by Shift.release,
// which clears held first. Ignore a competing up on the same side only
// while that virtual source is still down. Leave other input untouched.
function protects(shift,input){
 return shift.held&&input.type==='keyUp'&&input.code===(shift.right?'ShiftRight':'ShiftLeft')
}
function shiftCommand(down,right=false){
 return ['Input.dispatchKeyEvent',{
   type:down?'rawKeyDown':'keyUp',key:'Shift',code:right?'ShiftRight':'ShiftLeft',
   location:right?2:1,windowsVirtualKeyCode:16,nativeVirtualKeyCode:right?60:56,
   modifiers:down?8:0
 }]
}
// Select a keyboard for this source only. No AppKit activation, window
// raising, first-responder change, or WebContents.focus on a virtual press.
function selectInstrument(l){
 l.selected=true;l.refused=false
}
function focusState(l){
 if(!l||l.win.isDestroyed()||l.page.isDestroyed())return 'closed'
 if(!l.win.isFocused())return 'background'
 if(l.page.isFocused())return 'page'
 return l.win.webContents.isFocused()?'toolbar':'window'
}
function buttonHit(sample,lanes,top){
 const at=sample[15]
 if(sample[2]!==1||sample[10]!==-1||(at!==0&&at!==1))return -1
 const rect=lanes[at]?.shiftRect
 const x=sample[11+at*2],y=sample[12+at*2]+top
 if(!rect||!Number.isFinite(x)||!Number.isFinite(y))return -1
 return x>=rect[0]&&x<rect[2]&&y>=rect[1]&&y<rect[3]?at:-1
}
function validRect(v,width,top){
 return Array.isArray(v)&&v.length===4&&v.every(Number.isFinite)&&
   v[0]>=0&&v[2]<=width+1&&v[1]>=0&&v[3]<=top&&
   v[2]-v[0]>12&&v[2]-v[0]<=180&&v[3]-v[1]>12&&v[3]-v[1]<=50
}
// Resolve the owner before this step. The OS recipient is only a diagnostic.
// Ignore a stale press but always allow the matching release to clean up.
function routeShift(l,sample,button,ready,age){
 const kind=sample[2],s=l.keys
 if(sample[1]!==l.pointer.pid||!sample[1])return false
 if(kind===9||kind===10){
   const side=sample[7]===2?'right':'left'
   if(kind===10){l.shift.release(side);return true}
   s.tagged++
   if(!ready||l.refused||age>600){s.blocked++;return true}
   if(sample[10]!==l.id)s.redirected++
   l.shift.press(side)
   return true
 }
 if(l.shift.has('button')){
   if(kind===3)l.shift.release('button')
   if(kind<=4)return true
 }
 if(!button)return false
 if(!ready||l.pointer.held||age>600){s.blocked++;return true}
 l.refused=false
 s.buttons++
 l.shift.press('button')
 return true
}
// One independent key per page. Two sources for the same key cannot
// release one another. Every hold has its own fail-safe deadline.
class Shift {
 constructor(send,clock=()=>performance.now()){
   this.send=send;this.clock=clock;this.sources=new Map();this.right=false
 }
 has(source){return this.sources.has(source)}
 get held(){return this.sources.size>0}
 press(source){
   if(this.has(source))return false
   this.sources.set(source,this.clock())
   if(this.sources.size===1){
     this.right=source==='right'
     this.send(true,this.right,source)
   }
   return true
 }
 release(source,reason='released'){
   if(!this.sources.delete(source))return false
   if(!this.held)this.send(false,this.right,reason)
   return true
 }
 stop(reason='stopped'){
   if(!this.held)return
   this.sources.clear()
   this.send(false,this.right,reason)
 }
 tick(now=this.clock()){
   for(const [source,start] of this.sources)if(now-start>=LIMIT)this.release(source,'timeout')
 }
}
function stats(){
 return {selectedCount:0,documentFocus:null,tagged:0,redirected:0,buttons:0,toolbar:0,blocked:0,protected:0,
   sent:0,released:0,down:0,up:0,dom:false,initial:null,peak:null,lastMs:0,source:'',cleanup:0}
}
function reading(n){return Number.isInteger(n)&&n>=0&&n<=100?n:null}
function observed(s,code,value,now){
 const air=reading(value)
 if(code===14&&!s.dom){
    s.dom=true;s.down++;s.initial=air;s.peak=air;s.started=now
    return 'down'
 }
 if(!s.dom)return ''
 if(air!==null&&(s.peak===null||air>s.peak))s.peak=air
 if(code===15||code===17){
    s.dom=false;s.lastMs=Math.round(now-s.started);delete s.started
    if(code===15)s.up++
    else s.cleanup++
    return code===15?'up':'cleared'
 }
 return ''
}
module.exports={LIMIT,Shift,shiftCommand,selectInstrument,focusState,buttonHit,validRect,routeShift,stats,observed,protects}
