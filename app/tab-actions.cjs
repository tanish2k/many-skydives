'use strict'
const {isSecure}=require('./policy.cjs')
const TOP=132,DEMO_TOP=36,MAX_TABS=16
// Two extra slots are only for a permitted, user-initiated website child.
// A full search session should still be able to open a sign-in or fare.
const SITE_LIMIT=MAX_TABS+2
const dispositions=new Set(['foreground-tab','background-tab','new-window','default'])
// A short, single-use popup allowance, scoped to the active document. Input
// comes from Chromium's main-process hooks. Never read a site's form fields.
class Gesture {
 constructor(){this.clear()}
 clear(){this.until=-Infinity}
 arm(now){this.until=now+5000}
 take(now){
   const ok=Number.isFinite(now)&&now<=this.until
   this.clear()
   return ok
 }
}
function canOpen(details){
 return dispositions.has(details.disposition)&&
   (isSecure(details.url)||details.url==='about:blank')
}
const buttons=new Set(['new-tab','prev-tab','next-tab','back','forward','reload'])
const indexed=new Set(['select-tab','close-tab'])
function validTargets(message,width,current,ids,top=TOP){
 if(!message||message.current!==current||!Array.isArray(message.buttons)||
   message.buttons.length>SITE_LIMIT*2+(top===DEMO_TOP?3:6))return []
 return message.buttons.filter(row=>{
   if(!Array.isArray(row)||row.length!==6)return false
   const [action,id,x,y,r,b]=row
   if(top===DEMO_TOP&&['back','forward','reload'].includes(action))return false
   return (buttons.has(action)?id===0:indexed.has(action)&&ids.includes(id))&&
      [x,y,r,b].every(Number.isFinite)&&x>=0&&r<=width+1&&y>=0&&b<=top&&
      r-x>=8&&r-x<=242&&b-y>=12&&b-y<=40
 })
}
function tabHit(sample,lanes){
 const i=sample[15]
 if(sample[2]!==1||sample[10]!==-1||(i!==0&&i!==1))return null
 const x=sample[11+i*2],y=sample[12+i*2]+(lanes[i]?.top??TOP)
 const hit=lanes[i]?.targets?.find(([, ,left,top,right,bottom])=>
   x>=left&&x<right&&y>=top&&y<bottom)
 return hit?{lane:i,action:hit[0],id:hit[1]}:null
}
// Mac virtual keycodes. The native monitor emits only the listed chords.
const numbers=[18,19,20,21,23,22,26,28,25]
function tabShortcut(code,mods,ids){
 if(mods===4){
   if(code===17)return ['new-tab']
   if(code===13)return ['close-tab']
   const n=numbers.indexOf(code)
   if(n>=0&&ids[n===8?ids.length-1:n])return ['select-tab',ids[n===8?ids.length-1:n]]
 }
 if(mods===2&&code===48||mods===12&&code===30)return ['next-tab']
 if(mods===10&&code===48||mods===12&&code===33)return ['prev-tab']
 return null
}
module.exports={TOP,DEMO_TOP,MAX_TABS,SITE_LIMIT,Gesture,canOpen,validTargets,tabHit,tabShortcut}
