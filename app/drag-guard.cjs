'use strict'
// In the bundled Electron build, a debugger mouse command enters
// before-mouse-event on this stack. Another mouse path (including native
// tracking) can also reach that hook without passing through the PID router.
// Only admit our own dispatch while a virtual mouse is held. Keep this per
// WebContents. Coordinates can be frame relative, scaled or even identical
// for an unrelated event, so they are deliberately NOT the identity check.
const types={mousePressed:'mouseDown',mouseMoved:'mouseMove',mouseReleased:'mouseUp',mouseWheel:'mouseWheel'}
class DragGuard{
 constructor(){this.sending=null}
 dispatch(page,method,params){
   const previous=this.sending
   this.sending=method==='Input.dispatchMouseEvent'?types[params.type]:null
   try{return page.debugger.sendCommand(method,params)}
   finally{this.sending=previous}
 }
 blocks(mouse,held){
   if(!held)return false
   if(this.sending&&this.sending===mouse.type){
     this.sending=null
     return false
   }
   return true
 }
}
module.exports={DragGuard}
