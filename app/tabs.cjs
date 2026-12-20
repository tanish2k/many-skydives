'use strict'
const {WebContentsView}=require('electron')
const {join}=require('node:path')
const {isSecure,instrument,address}=require('./policy.cjs')
const {START,isLab,isStart,allowed,fresh}=require('./typing.cjs')
const {isDrag}=require('./drag-check.cjs')
const {Gesture,canOpen,MAX_TABS,SITE_LIMIT}=require('./tab-actions.cjs')
const {DragGuard}=require('./drag-guard.cjs')
const {performance}=require('node:perf_hooks')

// Each window owns one collection. The selected page alone is attached to the
// window. Background pages keep their Chromium history, session and form state.
class Tabs {
 constructor(id,win,session,hooks){
   this.id=id;this.win=win;this.hooks=hooks
   this.items=[];this.current=null;this.disposed=false;this.continuous=false
   this.prefs=Object.freeze({session,preload:join(__dirname,'observer.cjs'),sandbox:true,
     nodeIntegration:false,nodeIntegrationInWorker:false,nodeIntegrationInSubFrames:false,
     contextIsolation:true,webSecurity:true,webviewTag:false,allowRunningInsecureContent:false,
     backgroundThrottling:false,autoplayPolicy:'document-user-activation-required',
     spellcheck:false,safeDialogs:true})
 }
 ids(){return this.items.map(t=>t.id)}
 index(){return this.items.indexOf(this.current)}
 // Off at launch. Changed only through the browser's own menu or toolbar.
 // This permission never replaces the source's fresh click after a switch.
 allowTyping(enabled){
   this.continuous=!!enabled
   for(const t of this.items){
     if(t.page.isDestroyed())continue
     const url=t.page.getURL()
     if(isSecure(url)&&allowed(url,this.id))t.text={...fresh(),enabled:this.continuous&&!t.loading}
   }
 }
 active(t){return !this.disposed&&t===this.current&&!this.win.isDestroyed()&&!t.page.isDestroyed()}
 full(site=false){
   if(this.items.length<(site?SITE_LIMIT:MAX_TABS))return false
   this.hooks.note(this.items.length+' tabs. Close a tab first.')
   return true
 }
 url(t=this.current){
   const url=t.page.getURL()
   if(isStart(url,this.id)||(!url&&isStart(t.destination,this.id)))return ''
   if(isSecure(url)||isLab(url,this.id)||isDrag(url,this.id))return url
   return isSecure(t.destination)||isLab(t.destination,this.id)?t.destination:''
 }
 model(){
   return this.items.map(t=>{
     const url=this.url(t)
     const host=isSecure(url)?new URL(url).hostname:''
     const title=t.page.getTitle().replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,128)
     return {id:t.id,title:title||host||(t.loading?'Loading…':'New tab'),host,loading:t.loading,failed:!!t.fault}
   })
 }
 // Open a manual tab, keeping locally served pages on a strict allowlist.
 open(url=START[this.id],manual=false){
   if(this.disposed||this.full()||(!allowed(url,this.id)&&!isDrag(url,this.id)&&!instrument(url)))return
   const t=this.create({},url,null,false,manual)
   this.go(url,true)
   return t
 }
 go(raw,internal=false){
   const t=this.current
   if(!this.active(t))return
   const url=internal&&(isLab(raw,this.id)||isStart(raw,this.id)||isDrag(raw,this.id))?raw:address(raw)
   if(!url){this.hooks.note('Enter a valid HTTPS website address.');return}
   this.hooks.stop('navigation')
   t.destination=url;t.fault=''
   t.page.loadURL(url).catch(e=>{
     if(!this.items.includes(t)||t.page.isDestroyed()||e.code==='ERR_ABORTED'||t.destination!==url)return
     if(!t.fault)this.fail(t,'Page unavailable')
     if(this.active(t))this.hooks.note('The page could not load. Check the address or reload.')
   })
 }
 create(options,destination,opener,background,manual=false){
   // For new windows adopt Chromium's own WebContents. Replaying the address
   // would drop form bodies, opener references and scripted redirects.
   // The Electron constructor writes an adopted WebContents into the
   // preferences object. Reusing it can alias the next manual tab.
   const init={webPreferences:{...this.prefs}}
   if(options.webContents)init.webContents=options.webContents
   const view=new WebContentsView(init)
   const page=view.webContents
   const t={id:page.id,page,view,destination,opener:opener?.id,loading:true,activated:false,
     fault:'',text:fresh(),grant:new Gesture(),guard:new DragGuard(),point:null}
   this.items.push(t)
   this.wire(t)
   if(background){page.setAudioMuted(true);this.hooks.changed()}
   else this.select(t.id,manual)
   return t
 }
 select(id,manual=false){
   const t=this.items.find(it=>it.id===id)
   if(this.disposed||!t||this.win.isDestroyed()||t.page.isDestroyed())return
   if(t===this.current){if(manual)this.hooks.focus();return}
   const old=this.current
   if(old){
     old.grant.clear()
     this.hooks.leave(old)
     if(!old.page.isDestroyed()){
       old.page.setAudioMuted(true)
       if(old.page.debugger.isAttached()){
         old.page.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:false}).catch(()=>{})
       }
     }
     this.win.contentView.removeChildView(old.view)
   }
   this.current=t
   this.win.contentView.addChildView(t.view)
   t.page.setAudioMuted(false)
   this.hooks.enter(t)
   if(manual)this.hooks.focus()
   this.hooks.changed()
 }
 cycle(step,manual){
   const n=this.items.length
   if(n>1)this.select(this.items[(this.index()+step+n)%n].id,manual)
 }
 close(id=this.current?.id,manual=false){
   const t=this.items.find(it=>it.id===id)
   if(!t||this.disposed||t.page.isDestroyed())return
   t.returnFocus=manual
   t.closeRequested=performance.now()
   const force=performance.now()<t.discardUntil
   t.page.close({waitForBeforeUnload:!force})
 }
 remove(t){
   const index=this.items.indexOf(t)
   if(this.disposed||index<0)return
   this.items.splice(index,1)
   if(this.current!==t){this.hooks.changed();return}
   // Prefer the tab that opened this result. Keep the paired Mac window alive
   // even when the last tab closes.
   const next=this.items.find(it=>it.id===t.opener)||this.items[index]||this.items[index-1]
   if(next)this.select(next.id,t.returnFocus)
   else this.open(START[this.id],t.returnFocus)
 }
 dispose(){
   this.disposed=true
   for(const {page} of this.items.splice(0))if(!page.isDestroyed())page.close()
 }
 fail(t,why){
   t.loading=false
   if(this.active(t))this.hooks.failure(why)
   else t.fault=why
 }
 popup(t,details){
   if(!this.active(t)||!isSecure(t.page.getURL()))return {action:'deny'}
   if(!canOpen(details)){
     this.hooks.note('Blocked a link outside HTTPS.')
     return {action:'deny'}
   }
   if(!t.grant.take(performance.now())){
     this.hooks.note('Pop-up blocked. Click the link again to open it in a tab.')
     return {action:'deny'}
   }
   if(this.full(true))return {action:'deny'}
   return {action:'allow',outlivesOpener:true,
     overrideBrowserWindowOptions:{show:false,webPreferences:{...this.prefs}},
     createWindow:options=>this.create(options,details.url,t,details.disposition==='background-tab').page}
 }
 wire(t){
   const {page}=t
   const active=()=>this.active(t)
   page.on('before-mouse-event',(e,m)=>{
     if(!active())return
     if(this.hooks.blockMouse(t,m)){e.preventDefault();return}
     if(m.type==='mouseDown')t.grant.arm(performance.now())
   })
   page.on('before-input-event',(e,input)=>{
     if(!active())return
     this.hooks.input(e,input,page)
     if(!e.defaultPrevented&&input.type==='keyDown'&&!input.isAutoRepeat&&
        ['Enter','NumpadEnter','Space'].includes(input.code))t.grant.arm(performance.now())
   })
   page.on('will-navigate',(e,url)=>{
     if(!isSecure(e.url??url)){
       e.preventDefault()
       if(active())this.hooks.note('This browser supports HTTPS pages only.')
     }
   })
   page.on('will-redirect',(e,url,_same,main)=>{
     if((e.isMainFrame??main)&&!isSecure(e.url??url))e.preventDefault()
   })
   page.on('will-attach-webview',e=>e.preventDefault())
   page.setWindowOpenHandler(details=>this.popup(t,details))
   page.on('did-start-navigation',(e,url,same,main)=>{
     if(!(e.isMainFrame??main)||(e.isSameDocument??same))return
     t.grant.clear()
     if(active())this.hooks.stop('navigation')
     const dest=e.url??url
     if(isSecure(dest))t.destination=dest
     t.loading=true;t.fault='';t.activated=false;t.text=fresh()
     t.closeRequested=undefined;t.discardUntil=undefined
     if(active())this.hooks.reset()
   })
   page.on('did-navigate-in-page',(_e,_url,main)=>{
     if(!main)return
     t.text.selected=false
     if(active())this.hooks.inPage()
   })
   page.on('did-finish-load',()=>{
     if(this.disposed||page.isDestroyed())return
     const url=page.getURL()
     t.loading=false
     // A script may allocate a blank child before assigning the actual URL.
     // Never arm input, display an inherited address or enable typing there.
     if(url==='about:blank'){t.destination='';return}
     if(!allowed(url,this.id)&&!isDrag(url,this.id)&&!instrument(url)){this.fail(t,'Page unavailable');return}
     if(isLab(url,this.id)||isStart(url,this.id)||(this.continuous&&allowed(url,this.id)))t.text.enabled=true
     t.destination=url
     if(active())this.hooks.ready(t)
   })
   page.on('did-fail-load',(_e,code,_message,_url,main)=>{
     if(main&&code!==-3)this.fail(t,'Load error '+code)
   })
   page.on('render-process-gone',()=>this.fail(t,'Renderer stopped. Reload.'))
   page.debugger.on('detach',()=>{if(active())this.fail(t,'Input disconnected. Reload.')})
   page.on('will-prevent-unload',()=>{
     if(!(performance.now()-t.closeRequested<5000)){
       if(active())this.hooks.note('Unsaved changes. Finish editing before leaving this page.')
       return
     }
     if(!active())this.select(t.id,t.returnFocus)
     t.discardUntil=performance.now()+5000
     if(active())this.hooks.note('Unsaved changes. Close this tab again within 5 seconds to discard them.',5000)
   })
   page.on('close',()=>this.remove(t))
   page.once('destroyed',()=>this.remove(t))
 }
}
module.exports={Tabs}
