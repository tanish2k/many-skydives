'use strict'
// A touch belongs to one Chromium target. Real mouse and trackpad events
// cannot change that contact's buttons or cancel its pointer capture.
function command(lane,event,touch){
 const {type,x,y,button,modifiers}=event
 if(!touch||button!=='left'||type==='mouseWheel')return ['Input.dispatchMouseEvent',event]
 const kind={mousePressed:'touchStart',mouseMoved:'touchMove',mouseReleased:'touchEnd'}[type]
 if(!kind)throw new Error('Unknown input event')
 const touchPoints=kind==='touchEnd'?[]:[{x,y,id:lane+1,radiusX:2,radiusY:2,force:.64}]
 return ['Input.dispatchTouchEvent',{type:kind,touchPoints,modifiers}]
}
async function focusChannel(page,useTouch){
 if(!page.debugger.isAttached())page.debugger.attach()
 await page.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true})
 await page.debugger.sendCommand('Emulation.setTouchEmulationEnabled',{enabled:useTouch,maxTouchPoints:2})
}
module.exports={command,focusChannel}
