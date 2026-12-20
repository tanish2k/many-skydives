'use strict'
const $=id=>document.getElementById(id)
const id=new URLSearchParams(location.search).get('id')==='1'?1:0
const letter=id?'B':'A'
document.body.classList.toggle('b',id===1)
$('letter').textContent=letter
$('playKeys').textContent='Keys → '+letter
$('stop').textContent='Stop '+letter
const address=$('address'),tabs=$('tabs')
const badge=$('letter'),body=document.body
let demo=true
function layout(state){
 const before=$('signals').offsetWidth
 const changed=demo!==state.demo||body.classList.contains('warning')!==!!state.notice
 if(demo!==state.demo&&document.activeElement===address)dismissAddress()
 demo=state.demo
 body.classList.toggle('demo',demo)
 body.classList.toggle('warning',!!state.notice)
 const parent=demo?$('strip'):document.querySelector('header')
 if(badge.parentNode!==parent)parent.prepend(badge)
 const keys=$('keyState'),count=$('tabCount'),sound=$('audioState')
 keys.hidden=!state.canType||state.start||state.lab
 keys.dataset.mode=!state.typing?'off':state.typingHere?'ready':'click'
 text(keys,!state.typing?'Keys off':state.typingHere?'Keys → '+letter:'Click field')
 keys.title=!state.typing?'Enable Skydive typing in the Tab menu.':
   state.typingHere?'Skydive typing enabled for '+letter+'.':'Have this Skydive click its field before typing.'
 const n=state.tabs.length
 count.hidden=n<4
 text(count,n+' tabs')
 count.classList.toggle('near',n>=state.limit-2)
 count.title='Up to '+state.limit+' regular tabs, plus two slots for links opened by sites.'
 sound.hidden=!state.shift
 sound.style.visibility=state.audio?'visible':'hidden'
 return changed||before!==$('signals').offsetWidth
}
let lastUrl='',active=0,lastTabs='',lastBar=''
function text(el,v){if(el.textContent!==v)el.textContent=v}
for(const command of ['home','stop','reset','reload','back','forward','typing','new-tab','prev-tab','next-tab']){
  $(command).onclick=()=>window.directBrowserBar.press(command)
}
function fitTabs(){
 const strip=$('strip'),style=getComputedStyle(strip)
 const room=strip.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-32-(demo?34:0)-($('signals').offsetWidth?$('signals').offsetWidth+4:0)
 const overflow=tabs.children.length*137-3>room
 $('prev-tab').hidden=$('next-tab').hidden=!overflow
 tabs.classList.toggle('overflow',overflow)
 if(overflow){
   const space=tabs.clientWidth+3,count=Math.max(1,Math.floor(space/137))
   tabs.style.setProperty('--tab-width',(space/count-3)+'px')
 }
 const selected=tabs.querySelector('.active')
 if(!selected)return
 const clip=tabs.getBoundingClientRect(),r=selected.getBoundingClientRect()
 if(r.left<clip.left)tabs.scrollLeft-=Math.ceil(clip.left-r.left)
 else if(r.right>clip.right)tabs.scrollLeft+=Math.ceil(r.right-clip.right)
}
function tabRow(id){
 const row=document.createElement('div'),button=document.createElement('button'),name=document.createElement('span'),x=document.createElement('button')
 row.dataset.id=String(id);row.setAttribute('role','presentation')
 button.className='choose';button.setAttribute('role','tab')
 button.append(name)
 x.className='close';x.textContent='×'
 button.onclick=()=>window.directBrowserBar.press('select-tab',id)
 x.onclick=()=>window.directBrowserBar.press('close-tab',id)
 row.onauxclick=e=>{if(e.button===1){e.preventDefault();x.click()}}
 button.onkeydown=e=>{
   if(['ArrowLeft','ArrowRight'].includes(e.key)){
     e.preventDefault()
     window.directBrowserBar.press(e.key==='ArrowLeft'?'prev-tab':'next-tab')
   }
 }
 row.append(button,x);return row
}
function renderTabs(state){
 const changed=active!==state.current
 if(changed&&active&&document.activeElement===address)dismissAddress()
 active=state.current
 const signature=JSON.stringify([active,state.tabs])
 if(signature===lastTabs)return false
 lastTabs=signature
 const old=new Map(Array.from(tabs.children,row=>[Number(row.dataset.id),row]))
 state.tabs.forEach((tab,index)=>{
   const row=old.get(tab.id)||tabRow(tab.id)
   old.delete(tab.id)
   const [button,x]=row.children,selected=tab.id===active
   row.className='tab'+(selected?' active':'')+(tab.loading?' loading':'')+(tab.failed?' failed':'')
   // Page titles are untrusted strings. No page markup or remote icons
   // ever run or load in the browser controls.
   text(button.firstChild,tab.title)
   button.title=tab.title+(tab.host?'\n'+tab.host:'')
   button.setAttribute('aria-selected',String(selected))
   button.tabIndex=selected?0:-1
   x.title='Close tab'+(selected?' (⌘W)':'')
   x.setAttribute('aria-label','Close '+tab.title)
   if(tabs.children[index]!==row)tabs.insertBefore(row,tabs.children[index]||null)
 })
 for(const row of old.values())row.remove()
 fitTabs()
 return true
}
document.querySelector('form').onsubmit=e=>{
 e.preventDefault()
 const url=address.value
 dismissAddress()
 window.directBrowserBar.press('go',url)
}
address.onkeydown=e=>{if(e.key==='Escape')dismissAddress()}
const edit=value=>window.directBrowserBar.press('editing',value)
address.onfocus=()=>{address.select();edit(true)}
function finishAddress(){
 address.value=lastUrl;edit(false)
 if(body.classList.contains('locating')){
   body.classList.remove('locating')
   fitTabs();sendBounds()
 }
}
function dismissAddress(){
 address.blur()
 if(body.classList.contains('locating'))finishAddress()
}
address.onblur=finishAddress
window.addEventListener('blur',()=>{if(body.classList.contains('locating'))dismissAddress()})
window.addEventListener('focus',()=>edit(document.activeElement===address))
// A background WebContents can change its active element without firing blur.
// Check only while the temporary location field is open in that state.
function checkAddress(){
 if(!body.classList.contains('locating'))return
 if(document.activeElement!==address)finishAddress()
 else if(!document.hasFocus())requestAnimationFrame(checkAddress)
}
window.directBrowserBar.listen(()=>{
 if(demo&&!body.classList.contains('locating')){
   body.classList.add('locating');fitTabs();requestAnimationFrame(checkAddress)
 }
 address.focus();address.select();sendBounds()
})
const key=$('shift')
key.setAttribute('aria-label','Hold Shift '+letter+' to inhale')
let held=null
const send=value=>window.directBrowserBar.press('shift',value)
function lift(){
 if(held!==null){held=null;send(false)}
}
key.onpointerdown=e=>{
 if(!e.isTrusted||e.button!==0||held!==null)return
 e.preventDefault()
 key.setPointerCapture(e.pointerId)
 held=e.pointerId;send(true)
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])key.addEventListener(type,e=>{
 if(e.pointerId===held)lift()
})
key.onkeydown=e=>{
 if(!e.isTrusted||e.repeat||held!==null||!['Space','Enter'].includes(e.code))return
 e.preventDefault();held=e.code;send(true)
}
key.onkeyup=e=>{if(e.code===held)lift()}
key.onblur=lift
window.addEventListener('blur',lift)
function sendBounds(){
 const r=key.getBoundingClientRect()
 window.directBrowserBar.press('shift-rect',demo||key.hidden?null:[r.left,r.top,r.right,r.bottom])
 const buttons=[]
 const add=(el,action,id=0,clip)=>{
   if(el.disabled||el.hidden)return
   const b=el.getBoundingClientRect()
   const x=clip?Math.max(clip.left,b.left):b.left
   const right=clip?Math.min(clip.right,b.right):b.right
   if(right>x&&b.height)buttons.push([action,id,x,b.top,right,b.bottom])
 }
 const clip=tabs.getBoundingClientRect()
 for(const row of tabs.children){
   add(row.firstChild,'select-tab',Number(row.dataset.id),clip)
   add(row.lastChild,'close-tab',Number(row.dataset.id),clip)
 }
 for(const action of ['new-tab','prev-tab','next-tab','back','forward','reload'])add($(action),action)
 window.directBrowserBar.press('tab-layout',{current:active,buttons,demo})
}
new ResizeObserver(sendBounds).observe(key)
tabs.addEventListener('scroll',sendBounds,{passive:true})
window.addEventListener('resize',()=>{fitTabs();sendBounds()})
const seconds=ms=>(ms/1000).toFixed(1)+' s'
window.directBrowserBar.report(state=>{
 const layoutChanged=layout(state)
 const tabsChanged=renderTabs(state)
 if(layoutChanged&&!tabsChanged)fitTabs()
 lastUrl=state.url
 if(document.activeElement!==address&&address.value!==state.url)address.value=state.url
 text($('source'),state.source)
 text($('phase'),state.phase)
 $('phase').classList.toggle('warn',state.caution)
 $('stageStat').hidden=!state.instrumentPair
 text($('stage'),seconds(state.stageMs))
 $('duetStat').hidden=!state.instrumentPair
 $('duetStat').title='VĀYU audio together, including keys. Longest stretch '+seconds(state.longestDuetMs)+'.'
 text($('both'),seconds(state.duetMs))
 text($('overlap'),seconds(state.overlapMs))
 $('sound').classList.toggle('on',state.audio)
 text($('sound').querySelector('span'),state.audio?'Audio':'Quiet')
 $('back').disabled=!state.back
 $('forward').disabled=!state.forward
 $('reset').disabled=state.active
 $('playKeys').hidden=!state.playing
 $('typing').hidden=!state.canType||state.start
 $('typing').setAttribute('aria-pressed',String(state.typing))
 text($('typing'),state.typing?(state.typingHere?'Typing → '+letter:'Click to type'):'Typing off')
 $('typing').title=state.continuous&&!state.lab?'Turn off Skydive typing across all web tabs in '+letter:
   'Allow the assigned Skydive to type on this page after its own click. Full navigation clears this permission.'
 $('typed').hidden=!state.typing||state.start
 text($('typed'),state.continuous&&!state.lab?'Typing in all '+letter+' tabs':state.strokes+' key actions')
 document.body.classList.toggle('typing',state.typing)
 $('reset').disabled=state.active||state.lab
 $('reset').title=state.lab?'Use File → Open typing test in both windows to start fresh.':'Clear the counters when both pointers are up'
 if(key.hidden===(!demo&&state.shift)){
   key.hidden=demo||!state.shift
   if(key.hidden)lift()
   sendBounds()
 }
 key.classList.toggle('wait',state.pressed&&!state.confirmed)
 key.setAttribute('aria-pressed',String(state.confirmed))
 text($('key'),state.confirmed?'Shift ↓':'⇧ Shift')
 text($('air'),state.peak!==null?state.peak+'%':'')
 $('notice').hidden=!state.notice
 text($('notice'),state.notice)
 const bar=JSON.stringify([state.back,state.forward,state.shift,state.playing,state.canType,state.start,state.typing])
 if(layoutChanged||tabsChanged||bar!==lastBar){sendBounds();lastBar=bar}
})
window.directBrowserBar.press('ready')
