'use strict'
// The built-in practice pages update their own feedback. On the public
// instrument this observer only measures. No other sites are observed.
const {ipcRenderer}=require('electron')
if(process.isMainFrame&&/^direct-check:\/\/start\/[ab]$/.test(location.href)){
 document.addEventListener('DOMContentLoaded',()=>{
   const address=document.getElementById('website')
   document.querySelector('form').addEventListener('submit',event=>{
     event.preventDefault()
     if(event.isTrusted)ipcRenderer.send('start-open',address.value)
   })
 })
}
if(process.isMainFrame&&/^direct-check:\/\/typing\/[ab]$/.test(location.href)){
 document.addEventListener('DOMContentLoaded',()=>{
   const fields=[document.getElementById('place'),document.getElementById('notes')]
   const expected=Array.from(document.querySelectorAll('code'),c=>c.textContent)
   const peer=location.pathname==='/a'?['Coral 84','Dawn Reef?']:['Cebu 27','Blue Bay!']
   let changes=0,tabs=0
   function report(kind){
     let matches=0,other=false
     fields.forEach((el,i)=>{
       const equal=el.value===expected[i]
       el.classList.toggle('matched',equal)
       if(equal)matches++
       if(peer.some(word=>el.value.includes(word)))other=true
     })
     document.querySelector('main').classList.toggle('pass',matches===2)
     document.getElementById('match').textContent=matches===2?'✓ Both samples match':matches+' of 2 matched'
     document.getElementById('activity').textContent=changes+' edits  ·  '+tabs+' Tab'
     ipcRenderer.send('typing-observation',kind,matches,other)
   }
   for(const el of fields)el.addEventListener('input',e=>{if(e.isTrusted){changes++;report(1)}})
   document.addEventListener('keydown',e=>{if(e.isTrusted&&e.key==='Tab'){tabs++;report(2)}},true)
 })
}
if(process.isMainFrame&&/^direct-check:\/\/drag\/[ab]$/.test(location.href)){
 document.addEventListener('DOMContentLoaded',()=>{
   const $=id=>document.getElementById(id)
   const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d')
   const color=getComputedStyle(document.body).getPropertyValue('--accent')
   let active=null
   function size(){
     const scale=window.devicePixelRatio
     canvas.width=Math.round(canvas.clientWidth*scale)
     canvas.height=Math.round(canvas.clientHeight*scale)
     ctx.setTransform(scale,0,0,scale,0,0)
   }
   size()
   new ResizeObserver(size).observe(canvas)
   function observe(e,kind){
     const {clientX:x,clientY:y}=e
     const a=$('start').getBoundingClientRect(),b=$('end').getBoundingClientRect()
     const dx=x-(a.x+a.width/2),radius=Math.max(a.width/2+6,22)
     const zone=Math.hypot(dx,y-a.y-a.height/2)<=radius?'start':
       Math.hypot(dx,y-b.y-b.height/2)<=radius?'end':Math.abs(dx)>32?'outside':'path'
     ipcRenderer.send('drag-observation',kind,x,y,zone,!!(e.buttons&1))
     const box=canvas.getBoundingClientRect()
     if(kind==='down'){
       ctx.clearRect(0,0,canvas.width,canvas.height)
       ctx.strokeStyle=color;ctx.lineWidth=3;ctx.lineCap='round';ctx.lineJoin='round'
       ctx.beginPath();ctx.moveTo(x-box.x,y-box.y)
     }else if(kind!=='cancel'){
       ctx.lineTo(x-box.x,y-box.y);ctx.stroke()
     }
   }
   canvas.addEventListener('pointerdown',e=>{
     if(!e.isTrusted||e.button!==0||active!==null)return
     active=e.pointerId;canvas.setPointerCapture(active);observe(e,'down')
   })
   for(const [name,kind] of [['pointermove','move'],['pointerup','up'],['pointercancel','cancel'],['lostpointercapture','cancel']])
     canvas.addEventListener(name,e=>{
       if(!e.isTrusted||e.pointerId!==active)return
       if(kind!=='move')active=null
       observe(e,kind)
     })
   ipcRenderer.on('drag-status',(_e,s)=>{
     $('status').textContent=s.status
     $('status').className=s.failed?'fail':s.status==='Guides matched'?'clean':''
     $('overlap').textContent=((s.overlap||0)/1000).toFixed(1)+' s'
     for(const k of ['raw','sent','seen','extra','streak'])$(k).textContent=String(s[k]||0)
     $('blocked').textContent=String((s.blocked||0)+(s.protected?s.plain||0:0))
     $('protection').classList.toggle('off',!s.protected)
     $('detail').textContent=s.protected?
       'Plain moves '+(s.plain||0)+'   ·   Outside '+(s.outside||0)+'   ·   Wide drags '+(s.wide||0)+
       '   ·   Blocked at page '+(s.blocked||0)+'   ·   Best streak '+(s.best||0):
       'Drag protection off. Enable it in Pointers before rehearsing.'
   })
 })
}
if(process.isMainFrame && location.protocol==='https:' && !location.port &&
   (location.hostname==='playtime.sh'||location.hostname==='www.playtime.sh') &&
   /^\/vayu\/?$/.test(location.pathname)){
  const emit=n=>ipcRenderer.send('instrument-observation',n)
  const reportFocus=()=>ipcRenderer.send('instrument-observation',18,document.hasFocus())
  ipcRenderer.on('check-document-focus',reportFocus)
  window.addEventListener('focus',reportFocus)
  window.addEventListener('blur',reportFocus)
  // Chromium activates a document on touch release, or on mouse down.
  // Send just one activation flag.
  let activePage=false
  function checkActivation(){
    if(!activePage&&navigator.userActivation?.hasBeenActive){activePage=true;emit(13)}
  }
  // Confirm Shift at the actual instrument, including when it came through
  // the normal focused keyboard path. No printable keys or other page text.
  const sides=new Set()
  let timer=null,previous=null
  function breath(code){
    const gauge=document.querySelector('#volume #remaining')
    const v=gauge?.textContent
    const air=/^(?:100|[0-9]{1,2})%$/.test(v)?parseInt(v,10):null
    if(code!==16||air!==previous)ipcRenderer.send('instrument-observation',code,air,sides.has('ShiftRight'))
    previous=air
  }
  function clear(code){
    if(timer===null)return
    clearInterval(timer);timer=null;sides.clear();breath(code)
  }
  function edge(e){
    if(!e.isTrusted||e.repeat||(e.code!=='ShiftLeft'&&e.code!=='ShiftRight'))return
    if(e.type==='keydown'){
      sides.add(e.code)
      if(timer!==null)return
      breath(14)
      timer=setInterval(()=>breath(16),95)
    }else if(sides.delete(e.code)&&!sides.size)clear(15)
  }
  window.addEventListener('keydown',edge,true)
  window.addEventListener('keyup',edge,true)
  window.addEventListener('blur',e=>{if(e.isTrusted&&e.target===window)clear(17)})
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear(17)})
  let active=false,pid=null
  window.addEventListener('pointerdown',e=>{
    if(e.isTrusted&&e.button===0&&!active){
      active=true;pid=e.pointerId
      emit(e.pointerType==='touch'?11:12)
      emit(e.target?.tagName==='CANVAS'?1:e.target?.tagName==='INPUT'?9:10)
    }
  },true)
  window.addEventListener('pointermove',e=>{
    if(e.isTrusted&&active&&e.pointerId===pid&&(e.buttons&1)===1)emit(2)
  },true)
  window.addEventListener('pointerup',e=>{
    if(e.isTrusted&&active&&e.pointerId===pid&&e.button===0){active=false;emit(3)}
    if(e.isTrusted)checkActivation()
  },true)
  window.addEventListener('pointercancel',e=>{
    if(e.isTrusted&&active&&e.pointerId===pid){active=false;emit(4)}
  },true)
  window.addEventListener('blur',e=>{if(e.isTrusted&&active&&e.target===window){active=false;emit(5)}})
  window.addEventListener('gotpointercapture',e=>{if(e.isTrusted&&active&&e.pointerId===pid)emit(6)},true)
  window.addEventListener('lostpointercapture',e=>{if(e.isTrusted&&active&&e.pointerId===pid){active=false;emit(7)}},true)
  document.addEventListener('visibilitychange',()=>{if(active&&document.hidden){active=false;emit(8)}})
}
