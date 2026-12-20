'use strict'
// This exercises the actual two Chromium editors in memory with two simulated
// senders. It never activates a window, reads a clipboard or uses the network.
const {app,BrowserWindow,WebContentsView,ipcMain,protocol}=require('electron')
const {join}=require('node:path'),os=require('node:os'),fs=require('node:fs')
const assert=require('node:assert/strict')
const {LAB,routeText,fresh}=require('../app/typing.cjs')
const lab=require('../app/typing-lab.cjs')
const {command,focusChannel}=require('../app/contact.cjs')
const {resolve}=require('../app/pairing.cjs')
const {sandbox}=require('../app/policy.cjs')
const root=fs.mkdtempSync(join(os.tmpdir(),'direct-typing-'))
app.setPath('userData',root)
app.enableSandbox()
app.dock?.hide()
lab.register(protocol)
const lanes=[],pids=[1001,2002],events=[[],[]]
let gains=0
app.on('browser-window-focus',()=>gains++)
function cleanup(code){
 for(const l of lanes){if(!l.page.isDestroyed())l.page.close();if(!l.win.isDestroyed())l.win.destroy()}
 try{fs.rmSync(root,{recursive:true,force:true})}catch{}
 app.exit(code)
}
const guard=setTimeout(()=>{console.error('Typing test timed out');cleanup(2)},17000)
const both=fn=>Promise.all([0,1].map(fn))
const on=async(i,fn)=>lanes[i].page.executeJavaScript('('+fn.toString()+')()')
async function click(i){
 const {x,y}=await on(i,()=>{const b=document.querySelector('input').getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)}})
 for(const type of ['mousePressed','mouseReleased'])await lanes[i].page.debugger.sendCommand(
   ...command(i,{type,x,y,button:'left',buttons:type==='mousePressed'?1:0,modifiers:0,clickCount:1},false))
 assert.equal(await on(i,()=>document.activeElement.tagName),'INPUT')
 lanes[i].text.selected=true
}
async function type(i,s,code=0,mods=0){
 const sample=[1-i,pids[1-i],13,0,0,0,mods,code,0,0,1-i,0,0,0,0,-1,s]
 const r=resolve(sample,pids,true,false,false)
 assert.equal(r.lane,i)
 const lane=lanes[r.lane],job=routeText(lane,sample,true,2,Date.now())
 assert.ok(job,'Missing stroke '+code)
 await Promise.all(job.calls.map(row=>lane.page.debugger.sendCommand(...row)))
}
async function values(i){
 return on(i,()=>[document.querySelector('input').value,document.querySelector('textarea').value])
}
async function run(){
 ipcMain.on('typing-observation',(e,kind,exact,crossed)=>{
    const i=lanes.findIndex(l=>l.page===e.sender)
    if(i>=0)events[i].push({kind,exact,crossed})
 })
 for(let id=0;id<2;id++){
   const w=new BrowserWindow({width:980,height:780,show:false,webPreferences:{partition:'test-bar-'+id,sandbox:true}})
   const v=new WebContentsView({webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,
     partition:'test-typing-'+id,preload:join(__dirname,'../app/observer.cjs'),backgroundThrottling:false}})
   const page=v.webContents
   w.contentView.addChildView(v);v.setBounds({x:0,y:90,width:980,height:672})
   const ses=page.session
   sandbox(ses)
   lab.serve(ses,id)
   ses.protocol.handle('https',r=>r.url==='https://example.invalid/test'?
      new Response('<input><textarea></textarea><div contenteditable></div>',{headers:{'content-type':'text/html'}}):new Response(null,{status:403}))
   ses.protocol.handle('http',()=>new Response(null,{status:403}))
   // Override visibility only for this hidden renderer test.
   lanes.push({id,win:{isDestroyed:()=>w.isDestroyed(),isVisible:()=>true,isMinimized:()=>false,isFocused:()=>w.isFocused(),destroy:()=>w.destroy()},
     page,pointer:{pid:pids[1-id],ready:true},text:{...fresh(),enabled:true},loading:false})
   await w.loadURL('data:text/html,<input autofocus value="toolbar">')
   await page.loadURL(LAB[id]);await focusChannel(page,false)
 }
 await both(i=>click(i))
 assert.deepEqual(await both(i=>on(i,()=>[document.hasFocus(),document.activeElement.id,getComputedStyle(document.body).display])),[[true,'place','grid'],[true,'place','grid']])
 const first=['Cebu 27','Coral 84'],last=['Blue Bay!','Dawn Reef?']
 async function interleave(parts){
    for(let k=0;k<Math.max(...parts.map(s=>s.length));k++)await both(i=>parts[i][k]&&type(i,parts[i][k]))
 }
 await interleave(first)
 await both(i=>type(i,'',48))
 assert.deepEqual(await both(i=>on(i,()=>document.activeElement.id)),['notes','notes'])
 await interleave(last)
 for(const i of [0,1]){
    assert.deepEqual(await values(i),[first[i],last[i]])
    assert.ok(events[i].length>0)
    assert.ok(events[i].some(e=>e.kind===2)&&events[i].every(e=>!e.crossed))
    assert.equal(events[i].at(-1).exact,2)
    assert.equal(lanes[i].text.strokes,lanes[i].text.redirected)
 }
 const report={checks:events.map(a=>a.at(-1).exact),trustedEdits:events.map(a=>a.filter(e=>e.kind===1).length),
    redirected:lanes.map(l=>l.text.redirected),tabs:events.map(a=>a.filter(e=>e.kind===2).length)}
 console.log('TEST local two-field forms',JSON.stringify(report))
 // Same dispatcher, unrelated strings, two standard HTTPS editors served in memory.
 await both(async i=>{
   const l=lanes[i]
   await l.page.loadURL('https://example.invalid/test')
   await focusChannel(l.page,false)
   await click(i)
 })
 await both(i=>type(i,i?'Banana':'Mandarin'))
 await both(i=>type(i,'',123))
 await both(i=>type(i,'',51))
 await both(i=>type(i,i?'Z':'Q'))
 assert.deepEqual(await both(values),[['MandarQn',''],['BanaZa','']])
 await both(i=>type(i,'',0,4))
 await both(i=>type(i,i?'Papaya 9?':'Apo 4!'))
 await both(i=>type(i,'',48))
 await both(i=>type(i,i?'mañana':'日本語'))
 await both(i=>type(i,'',36))
 await both(i=>type(i,i?'🪸':'🐟'))
 assert.deepEqual(await both(values),[['Apo 4!','日本語\n🐟'],['Papaya 9?','mañana\n🪸']])
 await both(i=>type(i,'',48))
 await interleave(['Fresh 1','Fresh 2'])
 assert.deepEqual(await both(i=>on(i,()=>document.querySelector('div').textContent)),['Fresh 1','Fresh 2'])
 assert.equal(gains,0)
 console.log('PASS independent edits, Tab, backspace, arrow, select-all, newline, Unicode, contenteditable, macOS focus gains',gains)
 clearTimeout(guard);cleanup(0)
}
app.whenReady().then(run).catch(e=>{console.error(e);cleanup(1)})
