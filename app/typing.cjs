'use strict'
const {isSecure,instrument}=require('./policy.cjs')
const LAB=['direct-check://typing/a','direct-check://typing/b']
const START=['direct-check://start/a','direct-check://start/b']
const isStart=(url,id)=>START[id]===url&&(id===0||id===1)
const isLab=(url,id)=>LAB[id]===url&&(id===0||id===1)
const allowed=(url,id)=>isLab(url,id)||isStart(url,id)||(isSecure(url)&&!instrument(url))
const fresh=()=>({enabled:false,selected:false,received:0,redirected:0,strokes:0,edits:0,
  chunks:0,blocked:0,clipboard:0,failures:0,changes:0,tab:0,exact:0,crossed:false,
  first:null,last:null,firstChange:null,lastChange:null,background:0})
// KeyDown is followed by its own KeyUp. The editor and selection are maintained by
// the corresponding renderer. No system focus change, clipboard or text logging.
const controls=new Map([
 [36,['Enter',13,'\r']],[76,['Enter',13,'\r']],[48,['Tab',9]],[51,['Backspace',8]],
 [117,['Delete',46]],[123,['ArrowLeft',37]],[124,['ArrowRight',39]],
 [125,['ArrowDown',40]],[126,['ArrowUp',38]],[115,['Home',36]],[119,['End',35]],
 [116,['PageUp',33]],[121,['PageDown',34]]
])
const punctuation={
 ' ':['Space',32],'.':['Period',190],',':['Comma',188],'/':['Slash',191],'-':['Minus',189],
 '=':['Equal',187],';':['Semicolon',186],"'":['Quote',222],'[':['BracketLeft',219],
 ']':['BracketRight',221],'\\':['Backslash',220],'\x60':['Backquote',192]
}
function physical(key){
 const upper=key.toUpperCase()
 if(/^[a-z]$/i.test(key))return ['Key'+upper,upper.charCodeAt(0)]
 if(/^\d$/.test(key))return ['Digit'+key,key.charCodeAt(0)]
 const at=')!@#$%^&*('.indexOf(key)
 if(at>=0)return ['Digit'+at,48+at]
 return punctuation[key]||['',0]
}
function stroke(code,mods,value=''){
 if(!Number.isInteger(code)||code<0||code>255||!Number.isInteger(mods)||mods<0||mods>15)return null
 if(mods&6){
   if(mods===4&&code===0)return {kind:'edit',calls:[['Input.dispatchKeyEvent',{
     type:'rawKeyDown',key:'a',code:'KeyA',modifiers:4,nativeVirtualKeyCode:0,windowsVirtualKeyCode:65,commands:['selectAll']
   }],['Input.dispatchKeyEvent',{type:'keyUp',key:'a',code:'KeyA',modifiers:4,nativeVirtualKeyCode:0,windowsVirtualKeyCode:65}]]}
   return null
 }
 const control=controls.get(code)
 let key,dom,vk,text
 if(control){
   ;[key,vk,text]=control
   dom=key
 }else{
   if(typeof value!=='string'||!value||value.length>4096||/[\0-\x1f\x7f-\x9f\uf700-\uf8ff]/u.test(value))return null
   if(value.length>1)return {kind:'chunk',calls:[['Input.insertText',{text:value}]]}
   key=text=value
   ;[dom,vk]=physical(key)
 }
 const info={key,code:dom,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:code,modifiers:mods}
 const down=text?{...info,type:'keyDown',text,unmodifiedText:text}:{...info,type:'rawKeyDown'}
 return {kind:control?'edit':'text',calls:[['Input.dispatchKeyEvent',down],['Input.dispatchKeyEvent',{...info,type:'keyUp'}]]}
}
function target(l){
 return l.text.enabled&&!l.loading&&!l.fault&&l.pointer.ready&&!!l.pointer.pid&&
  !l.win.isDestroyed()&&!l.page.isDestroyed()&&l.win.isVisible()&&!l.win.isMinimized()&&
  l.page.debugger.isAttached()&&allowed(l.page.getURL(),l.id)
}
function routeText(l,packet,paired,age,ms){
 const t=l.text
 if(packet[2]!==13||!t.enabled||packet[1]!==l.pointer.pid||!packet[1])return null
 t.received++
 if(!paired||!t.selected||age>600||age<0||!Number.isFinite(age)||!target(l)){
   t.blocked++;return null
 }
 const job=stroke(packet[7],packet[6],packet[16])
 if(!job){
   if(packet[7]===9&&(packet[6]&4))t.clipboard++
   t.blocked++;return null
 }
 if(packet[10]===1-l.id)t.redirected++
 if(!l.win.isFocused())t.background++
 if(job.kind==='edit')t.edits++
 if(job.kind==='chunk')t.chunks++
 t.strokes++
 t.first??=ms;t.last=ms
 return job
}
function interval(a,b,start='firstChange',end='lastChange'){
 if(![a[start],a[end],b[start],b[end]].every(Number.isFinite))return 0
 return Math.max(0,Math.min(a[end],b[end])-Math.max(a[start],b[start]))
}
module.exports={LAB,START,isLab,isStart,allowed,fresh,stroke,target,routeText,interval}
