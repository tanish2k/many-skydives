'use strict'
// Only non-text VĀYU performance commands. AppKit sends an opaque number
// for these shortcuts, never characters, key strings, or the general keyboard.
const {performance}=require('node:perf_hooks')
const {LIMIT}=require('./shift.cjs')
// Keep the order in sync with native/ShiftRoute.hpp.
const keys=[
 ['KeyA','a',65,0],['KeyJ','j',74,38],['KeyK','k',75,40],['KeyL','l',76,37],
 ['Space',' ',32,49],
 ['ArrowLeft','ArrowLeft',37,123],['ArrowRight','ArrowRight',39,124],
 ['ArrowDown','ArrowDown',40,125],['ArrowUp','ArrowUp',38,126],
 ...[18,19,20,21,23,22].map((mac,i)=>['Digit'+(i+1),String(i+1),49+i,mac])
]
function command(token,down,shift,repeat=false){
 const row=keys[token-1]
 if(!row)throw Error('Unknown instrument command')
 const [code,key,windowsVirtualKeyCode,nativeVirtualKeyCode]=row
 return ['Input.dispatchKeyEvent',{
   type:down?'rawKeyDown':'keyUp',code,key:shift&&code.startsWith('Key')?key.toUpperCase():key,
   windowsVirtualKeyCode,nativeVirtualKeyCode,modifiers:shift?8:0,autoRepeat:repeat
 }]
}
class PlayKeys{
 constructor(send,clock=()=>performance.now()){
   this.send=send;this.clock=clock;this.active=new Map()
 }
 get held(){return this.active.size!==0}
 update(token,down){
   const key=keys[token-1]
   if(!key)return
   if(down){
     const repeat=this.active.has(token)
     if(repeat&&!key[0].startsWith('Arrow'))return
     if(!repeat)this.active.set(token,this.clock())
     this.send(token,true,repeat)
   }else if(this.active.delete(token))this.send(token,false,false)
 }
 stop(){
   for(const token of this.active.keys())this.update(token,false)
 }
 tick(time=this.clock()){
   for(const [token,start] of this.active)if(time-start>=LIMIT)this.update(token,false)
 }
 protects(input){
   if(input.type!=='keyUp'||!this.held)return false
   for(const token of this.active.keys())if(input.code===keys[token-1][0])return true
   return false
 }
}
module.exports={PlayKeys,command}
