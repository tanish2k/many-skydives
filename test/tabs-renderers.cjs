'use strict'
// Both windows use the same app code as the signed build. Keep the windows
// hidden and substitute local responses for every web request. The simulated
// senders never post system events or read anything from real Skydive sessions.
const {app,BrowserWindow,session,Menu}=require('electron')
const {join}=require('node:path'),os=require('node:os'),fs=require('node:fs')
const assert=require('node:assert/strict')
const {setTimeout:delay}=require('node:timers/promises')
const tmp=fs.mkdtempSync(join(os.tmpdir(),'direct-tabs-'))
app.setPath('appData',tmp)
app.setPath('userData',tmp)
app.setPath('sessionData',tmp)
app.dock?.hide()
app.enableSandbox()
const packaged=process.argv.includes('--packaged')
const code=packaged?join(__dirname,'../build/Direct Browser.app/Contents/Resources/app'):
 join(__dirname,'../app')
const load=name=>require(join(code,name))
const {start}=load('main.cjs')
const websiteData=load('website-data.cjs')
process.on('uncaughtException',e=>{console.error(e);app.exit(1)})
process.on('unhandledRejection',e=>{console.error(e);app.exit(1)})
const {TOP,DEMO_TOP,MAX_TABS,SITE_LIMIT}=load('tab-actions.cjs')
const {START,LAB}=load('typing.cjs')
const {HOME}=load('policy.cjs')
const native=packaged?load('Input.node'):require('../build/Input.node')
const owners=load('owners.cjs')
const sources=[451001,451002]
owners.ids=owners.mapped=async()=>sources
const pending=[],requests=[[],[]],real=[[],[]]
let gains=0,windows=0
app.on('browser-window-created',(_e,w)=>{
 windows++
 w.show=()=>{}
 w.moveTop=()=>{}
 w.isVisible=()=>true // only the input eligibility check sees a visible window
})
app.on('browser-window-focus',()=>gains++)
const base='https://flights.invalid/'
const hotel='https://hotels.invalid/'
const fixture='<!doctype html><html><head><title>Flight search</title><style>body{font:17px system-ui;margin:30px}input,button,a{font:inherit;margin:7px;padding:4px}input{width:170px}a{display:inline-block}</style></head><body>'+
 '<h2>Choose your flight</h2><input id="place" placeholder="Destination">'+
 '<a id="result" target="_blank" href="https://flights.invalid/result">Flight result</a>'+
 '<a id="regular" href="https://flights.invalid/regular">Same tab</a>'+
 '<form action="https://hotels.invalid/room" method="post" target="_blank"><input type="hidden" name="nights" value="4"><button id="post">Check rooms</button></form>'+
 '<button id="redirect" onclick="const child=window.open(\'about:blank\');setTimeout(()=>child.location=\'https://hotels.invalid/next\',150)">Redirect</button>'+
 '<button id="js" onclick="window.open(\'https://flights.invalid/detail\',\'_blank\',\'width=850,height=500\')">Details</button>'+
 '<button id="bad" onclick="window.open(\'http://flights.invalid/insecure\')">Blocked</button>'+
 '<button id="multi" onclick="window.open(\'https://flights.invalid/one\');window.open(\'https://flights.invalid/two\')">Multiple</button></body></html>'
const local=async(i,request)=>{
 const url=request.url
 const body=await request.text()
 requests[i].push([url,request.method,body])
 let content=url===HOME?fixture.replace('Flight search','Instrument test'):fixture
 if(url===base+'detail'||url===base+'result'||url===hotel+'room'||url===hotel+'next'){
   content='<title>'+(url.startsWith(hotel)?'Resort rooms':(i?'Bohol':'Cebu')+' · Flight details')+'</title>'+
   '<h1>Result '+(i?'B':'A')+'</h1><input id="place"><a id="regular" href="'+base+'regular">Fare details</a>'+
   '<a id="deeper" target="_blank" href="'+base+'deeper">Terms</a>'
 }
 if(url===base+'deeper')content='<title>Terms</title><p>Terms</p>'
 return new Response(content,{headers:{'content-type':'text/html;charset=UTF-8'}})
}
app.whenReady().then(()=>{
 for(const i of [0,1]){
   const ses=websiteData.profile(session,i)
   assert.ok(ses.isPersistent()&&ses.getStoragePath().startsWith(tmp+'/'))
   ses.protocol.handle('https',r=>local(i,r))
   ses.protocol.handle('http',r=>{real[i].push(r.url);return new Response('',{status:403})})
 }
})
const lanes=start({
  inset:n=>native.inset(n),attach:(...args)=>native.attach(...args),paint:(...args)=>native.paint(...args),
  scope:(...args)=>native.scope(...args),stop:()=>native.stop(),pair:()=>{},
  coverage:()=>[7,7],pull:()=>pending.length?[1234,...pending.splice(0)]:null
})
let stage='start'
function finish(code){
 native.stop()
 for(const l of lanes)if(l&&!l.win.isDestroyed())l.win.destroy()
 try{fs.rmSync(tmp,{recursive:true,force:true})}catch{}
 app.exit(code)
}
function dump(){
 console.log('Phase',stage,'window count',windows,'focus gains',gains)
 for(const l of lanes)if(l)console.log(l.id,l.tabs?.index(),l.tab?.loading,l.tab?.fault,l.pointer.ready,l.tab?.page?.isDestroyed()?'destroyed':l.tab?.page?.getURL(),l.targets?.length,l.notice)
}
function fail(e){console.error(e);dump();finish(1)}
const rehearsal=process.argv.includes('--rehearsal')
const guard=setTimeout(()=>fail(new Error('Timeout')),rehearsal?140000:50000)
async function wait(check,why,ms=3800){
 const until=Date.now()+ms
 while(Date.now()<until){if(await check())return;await delay(20)}
 throw new Error('Timed out waiting for '+why+' in '+stage)
}
const both=fn=>Promise.all([0,1].map(fn))
const inPage=(i,expr)=>lanes[i].page.executeJavaScript(expr)
const inBar=(i,expr)=>lanes[i].win.webContents.executeJavaScript(expr)
const at=(i,url)=>wait(()=>lanes[i]?.pointer.ready&&lanes[i]?.page.getURL()===url,'ready page '+i+' '+url)
const idle=async()=>{await wait(()=>pending.length===0,'input queue');await delay(45)}
const send=(i,kind,hit,x,y,mods=0,code=1,value='')=>{
 pending.push([i,sources[i],kind,x,y,1233,mods,code,0,0,hit,x,y,x,y,hit===-1?i:-1,value])
}
const key=(i,code,mods=4)=>send(i,14,1-i,0,0,mods,code)
const type=(i,word,code=0)=>send(i,13,1-i,0,0,0,code,word)
async function tap(i,selector,mods=0){
 const {x,y}=await inPage(i,'(()=>{const b=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)}})()')
 assert.ok(lanes[i].pointer.valid(x,y),'offscreen element '+selector)
 send(i,1,i,x,y,mods);send(i,3,i,x,y,mods)
 await idle()
}
async function control(i,action,id=0,sender=i){
 const find=()=>lanes[i].targets.find(([a,t])=>action===a&&t===id)
 await wait(find,'tab button '+action+' '+id)
 const [,,left,top,right,bottom]=find(),x=(left+right)/2,y=(top+bottom)/2-lanes[i].top
 for(const kind of [1,3]){
   send(sender,kind,-1,x,y)
   pending.at(-1)[15]=i
 }
 await idle()
}
async function screen(i,name,bar=true){
 if(!process.argv.includes('--screens'))return
 const l=lanes[i],wc=bar?l.win.webContents:l.page
 const im=await wc.capturePage(bar?{x:0,y:0,width:l.pointer.width,height:l.top}:undefined,{stayHidden:true})
 if(!im.isEmpty())fs.writeFileSync(join(__dirname,'../build/tabs-'+name+'.png'),im.toPNG())
}

async function run(){
 console.log('Testing '+(packaged?'staged app resources':'working source')+' '+load('package.json').version+' in Chromium '+process.versions.chrome)
 await both(i=>at(i,LAB[i]))
 assert.equal(requests.flat().length,0,'Startup uses local forms')
 for(const l of lanes)l.tabs.go(HOME)
 await both(i=>at(i,HOME))
 await wait(()=>lanes.every(l=>l.barReady&&l.targets.length&&l.pointer.pid),'two toolbars')
 assert.equal(windows,2)
 stage='demo chrome'
 const demo=Menu.getApplicationMenu().getMenuItemById('demo')
 const visible=i=>inBar(i,'Array.from(document.querySelectorAll("header button,input,section,output,nav,#playKeys"),e=>e.getClientRects().length?e.id||e.tagName:"").filter(Boolean)')
 async function cleanTabs(){
   await wait(()=>lanes.every(l=>l.top===DEMO_TOP&&l.targets.some(t=>t[0]==='new-tab')&&
       l.targets.some(t=>t[0]==='select-tab'&&t[1]===l.tab.id)&&!l.shiftRect),'always visible tabs')
   assert.deepEqual(await both(visible),[[],[]])
   for(const l of lanes){
     assert.equal(l.tab.view.getBounds().y,DEMO_TOP)
     assert.equal(l.tab.view.getBounds().height,l.win.getContentSize()[1]-DEMO_TOP)
     assert.equal(await inBar(l.id,'document.querySelector("#letter").innerText.trim()'),l.id?'B':'A')
     assert.equal(await inBar(l.id,'document.querySelectorAll("[role=tab]").length'),l.tabs.items.length)
     assert.ok(await inBar(l.id,'document.querySelector(".active .choose").getBoundingClientRect().width>40'))
     assert.ok(!l.targets.some(t=>['back','forward','reload'].includes(t[0])))
   }
 }
 assert.equal(demo.checked,true)
 await cleanTabs()
 if(rehearsal){
   const check=require('./rehearsal.cjs')
   await check({lanes,load,send,pending,key,tap,type,control,inPage,inBar,both,at,wait,idle,screen,base,hotel,
     HOME,START,Menu,tmp,gains:()=>gains,stage:s=>{stage=s}})
   assert.deepEqual(real,[[],[]])
   assert.equal(windows,2);assert.equal(gains,0)
   console.log('PASS two hidden windows, simulated senders, no macOS focus gains')
   clearTimeout(guard);finish(0);return
 }
 await screen(0,'demo-a');await screen(1,'demo-b')
 const origins=lanes.map(l=>l.tab.id)
 await control(0,'new-tab')
 await at(0,START[0])
 assert.equal(lanes[1].tabs.items.length,1)
 await cleanTabs()
 await control(0,'close-tab',lanes[0].tab.id)
 await at(0,HOME)
 await cleanTabs()
 lanes[1].win.webContents.send('address-focus')
 await wait(()=>inBar(1,'document.activeElement.id==="address"'),'address focus')
 assert.deepEqual(await visible(1),['address'])
 assert.ok(await inBar(1,'document.querySelector("#new-tab").getBoundingClientRect().right<document.getElementById("address").getBoundingClientRect().left'))
 await inBar(1,'document.activeElement.blur()')
 await wait(()=>inBar(1,'!document.body.classList.contains("locating")'),'temporary address dismissal')
 await cleanTabs()
 console.log('PASS badges, tab titles and + always visible, setup controls hidden, temporary address beside tabs')
 stage='demo view change during holds'
 send(0,1,0,350,430)
 send(1,1,1,380,420)
 await wait(()=>lanes.every(l=>l.pointer.held),'two instrument holds')
 demo.click()
 await delay(130)
 assert.ok(lanes.every(l=>l.top===DEMO_TOP&&l.pointer.held))
 send(0,3,0,350,430)
 await idle()
 assert.ok(!lanes[0].pointer.held&&lanes[1].pointer.held&&lanes.every(l=>l.top===DEMO_TOP))
 send(1,3,1,380,420)
 await wait(()=>lanes.every(l=>l.top===TOP&&!l.pointer.held&&l.shiftRect),'restore both sets of controls')
 assert.deepEqual(lanes.map(l=>l.tab.id),origins)
 assert.deepEqual(lanes.map(l=>l.pointer.pid),sources)
 assert.ok(lanes.every(l=>l.touch&&l.shiftRect[1]>=36&&l.tab.view.getBounds().y===TOP))
 console.log('PASS restoring controls defers until the last release, keeps both pages, assignments and arrow offsets')

 await screen(0,'instrument')
 stage='separate search forms'
 await both(async i=>{
   await inBar(i,'(()=>{let a=document.getElementById("address");a.value="'+base+'";a.form.requestSubmit();return true})()')
   await at(i,base)
   await wait(()=>inBar(i,'!document.querySelector("#typing").hidden'),'typing permission')
   await inBar(i,'document.getElementById("typing").click()')
   await wait(()=>lanes[i].text.enabled,'permission')
   await inPage(i,'localStorage.setItem("which","'+i+'")')
 })
 assert.notEqual(lanes[0].page.session,lanes[1].page.session)
 const original=lanes.map(l=>l.tab)
 await both(i=>tap(i,'#place'))
 await both(i=>wait(()=>lanes[i].text.selected,'editor selection'))
 type(0,'Cebu');type(1,'Bohol')
 await idle()
 assert.deepEqual(await both(i=>inPage(i,'document.querySelector("#place").value')),['Cebu','Bohol'])
 stage='demo form routing'
 demo.click()
 await cleanTabs()
 await both(i=>tap(i,'#place'))
 await both(i=>wait(()=>lanes[i].text.selected,'reselect fields in demo mode'))
 type(0,' Bay');type(1,' Reef')
 await idle()
 assert.deepEqual(await both(i=>inPage(i,'document.querySelector("#place").value')),['Cebu Bay','Bohol Reef'])
 await both(i=>tap(i,'#result'))
 await both(i=>at(i,base+'result'))
 await cleanTabs()
 assert.deepEqual(await both(i=>original[i].page.executeJavaScript('document.hasFocus()')),[false,false])
 await wait(()=>lanes.every(l=>l.targets.some(t=>t[0]==='close-tab')),'visible close controls')
 await delay(130)
 await screen(0,'demo-tabs');await screen(1,'demo-tabs-b')
 const reopened=lanes.map(l=>l.tab.id)
 await both(i=>control(i,'select-tab',original[i].id))
 await both(i=>at(i,base))
 await both(i=>control(i,'select-tab',reopened[i]))
 await both(i=>at(i,base+'result'))
 await cleanTabs()
 await both(i=>control(i,'close-tab',lanes[i].tab.id))
 await both(i=>at(i,base))
 await cleanTabs()
 assert.deepEqual(await both(i=>inPage(i,'document.querySelector("#place").value')),['Cebu Bay','Bohol Reef'])
 assert.ok(lanes.every(l=>l.text.enabled&&!l.text.selected))
 await both(i=>inPage(i,'document.querySelector("#place").value=document.querySelector("#place").value.split(" ")[0]'))
 demo.click()
 await wait(()=>lanes.every(l=>l.top===TOP&&l.targets.some(t=>t[0]==='new-tab')),'full controls')
 console.log('PASS simultaneous demo clicks and typing, tab results in both windows, close and return with edits intact')
 stage='simultaneous target blank'
 await both(i=>tap(i,'#result'))
 await both(i=>at(i,base+'result'))
 await wait(()=>lanes.every(l=>l.tabs.items.length===2&&l.targets.some(a=>a[0]==='close-tab')),'two pairs of tabs')
 assert.equal(windows,2)
 const result=lanes.map(l=>l.tab)
 for(const i of [0,1]){
   const l=lanes[i]
   assert.equal(result[i].page.session,original[i].page.session)
   assert.ok(!l.text.enabled&&!l.text.selected)
   assert.equal(await inPage(i,'localStorage.getItem("which")'),String(i))
   assert.equal(await inPage(i,'typeof require'),'undefined')
   assert.equal(await inPage(i,'document.hasFocus()'),true)
   assert.ok(original[i].page.isAudioMuted())
   assert.equal(original[i].page.isFocused(),false)
   assert.ok(l.win.contentView.children.includes(l.tab.view)&&!l.win.contentView.children.includes(original[i].view))
 }
 await both(i=>wait(()=>inBar(i,'!document.querySelector(".active").classList.contains("loading") && document.querySelector(".active .choose span").textContent.includes("Flight details")'),'ready tab label'))
 await delay(80)
 await screen(0,'pair-a');await screen(1,'pair-b')
 console.log('PASS two concurrent result links, distinct sessions, same-window storage, sandbox, two windows only')
 stage='input to reopened results'
 // Closing an opener's result can leave document.hasFocus() true after a
 // repeat open in Electron. Check actual keystrokes and clicks on both ends.
 console.log('Parent document focus after reopening',await both(i=>original[i].page.executeJavaScript('document.hasFocus()')))
 await both(i=>original[i].page.executeJavaScript('window.received=0;for(const t of ["pointerdown","keydown","input"])document.addEventListener(t,()=>window.received++,true);true'))
 await both(i=>inBar(i,'document.getElementById("typing").click()'))
 await wait(()=>lanes.every(l=>l.text.enabled),'enable result typing')
 await both(i=>tap(i,'#place'))
 type(0,'A');type(1,'B')
 await idle()
 assert.deepEqual(await both(i=>inPage(i,'document.getElementById("place").value')),['A','B'])
 assert.deepEqual(await both(i=>original[i].page.executeJavaScript('window.received')),[0,0])
 console.log('PASS hidden parent tabs receive zero presses, keydowns and edits after repeated result opens')
 stage='return via strip'
 await control(1,'select-tab',original[1].id,0)
 assert.equal(lanes[1].tab,result[1])
 assert.ok(lanes[0].missed>0)
 await both(i=>control(i,'select-tab',original[i].id))
 await both(i=>at(i,base))
 assert.deepEqual(await both(i=>inPage(i,'document.querySelector("#place").value')),['Cebu','Bohol'])
 assert.ok(lanes.every(l=>l.text.enabled&&!l.text.selected))
 await both(i=>control(i,'close-tab',result[i].id))
 await wait(()=>lanes.every(l=>l.tabs.items.length===1),'closing inactive result')
 console.log('PASS crossed tab click blocked, previous forms retained, fresh field click needed after switching')
 stage='POST and delayed popup'
 await Promise.all([tap(0,'#post'),tap(1,'#redirect')])
 await Promise.all([at(0,hotel+'room'),at(1,hotel+'next')])
 assert.ok(requests[0].some(([url,method,data])=>url===hotel+'room'&&method==='POST'&&data==='nights=4'))
 assert.ok(await inPage(1,'!!window.opener'))
 assert.equal(lanes[0].tabs.items.length,2)
 console.log('PASS targeted POST, scripted blank redirect and live opener')


 stage='close and new tab'
 key(0,13);key(1,13)
 await both(i=>at(i,base))
 await wait(()=>lanes.every(l=>l.tabs.items.length===1),'return to search')
 assert.ok(lanes.every(l=>l.tab===original[l.id]))
 key(0,17)
 await control(1,'new-tab')
 await both(i=>at(i,START[i]))
 await delay(100)
 await screen(0,'start',false)
 await both(i=>tap(i,'#website'))
 type(0,'flights.invalid');type(1,'hotels.invalid')
 await idle()
 assert.deepEqual(await both(i=>inPage(i,'document.querySelector("#website").value')),['flights.invalid','hotels.invalid'])
 type(0,'',36);type(1,'',36)
 await Promise.all([at(0,base),at(1,hotel)])
 assert.ok(lanes.every(l=>l.tabs.items.length===2&&!l.text.enabled))
 key(0,18);key(1,48,10)
 await wait(()=>lanes.every(l=>l.tab===original[l.id]),'originals active by shortcut')
 key(0,25);key(1,48,2)
 await wait(()=>lanes.every(l=>l.tabs.index()===1),'last tabs by shortcut')
 await both(i=>control(i,'close-tab',lanes[i].tab.id))
 await both(i=>at(i,base))
 console.log('PASS new tab with + and Command-T, two address submissions, Control-Tab, Command-number, active close')
 stage='background tabs and safe navigation'
 await both(i=>tap(i,'#result',4))
 await wait(()=>lanes.every(l=>l.tabs.items.length===2&&!l.tabs.items[1].loading),'two background results')
 for(const i of [0,1]){
   const l=lanes[i]
   assert.equal(l.tab,original[i])
   assert.equal(l.tabs.items[1].page.getURL(),base+'result')
   assert.ok(l.tabs.items[1].page.isAudioMuted())
   assert.equal(await inPage(i,'document.hasFocus()'),true)
   assert.equal(await l.tabs.items[1].page.executeJavaScript('typeof require'),'undefined')
 }
 await both(i=>control(i,'select-tab',lanes[i].tabs.items[1].id))
 await both(i=>at(i,base+'result'))
 await both(i=>tap(i,'#regular'))
 await both(i=>at(i,base+'regular'))
 assert.ok(lanes.every(l=>l.tabs.items.length===2))
 await both(i=>control(i,'back'))
 await both(i=>at(i,base+'result'))
 assert.ok(lanes.every(l=>l.page.navigationHistory.canGoForward()))
 await both(i=>tap(i,'#deeper'))
 await both(i=>at(i,base+'deeper'))
 assert.ok(lanes.every(l=>l.tabs.items.length===3))
 await both(i=>control(i,'close-tab',lanes[i].tabs.items[1].id))
 assert.ok(lanes.every(l=>l.tabs.items.length===2&&l.page.getURL()===base+'deeper'))
 key(0,13);key(1,13)
 await both(i=>at(i,base))
 console.log('PASS Command-click in background, normal navigation, per-tab history, nested results and closing an opener')
 stage='popup policy'
 await both(i=>inPage(i,'!!window.open("https://flights.invalid/unsolicited")'))
 await delay(200)
 assert.ok(lanes.every(l=>l.tabs.items.length===1))
 await both(i=>tap(i,'#bad'))
 await delay(100)
 assert.ok(lanes.every(l=>l.tabs.items.length===1))
 await both(i=>tap(i,'#multi'))
 await both(i=>at(i,base+'one'))
 await delay(120)
 assert.ok(lanes.every(l=>l.tabs.items.length===2))
 key(0,13);key(1,13)
 await both(i=>at(i,base))
 await both(i=>tap(i,'#js'))
 await both(i=>at(i,base+'detail'))
 assert.equal(BrowserWindow.getAllWindows().length,2)
 await both(i=>inPage(i,'window.close();true').catch(()=>false))
 await both(i=>at(i,base))
 console.log('PASS pop-ups require a click, additional pop-ups and HTTP denied, new-window scripts stay in tabs')
 stage='narrow windows'
 for(const i of [0,1]){
   const l=lanes[i]
   l.win.setSize(538,635)
   await wait(()=>l.pointer.width===538,'narrow size')
   await inPage(i,'document.title="<img src=x onerror=alert()> Reminder "+ "–".repeat(95);true')
 }
 for(let n=0;n<4;n++){
   key(0,17);key(1,17)
   await both(i=>wait(()=>lanes[i].tabs.items.length===n+2&&lanes[i].pointer.ready,'new tab '+n))
 }
 await delay(160)
 await both(async i=>{
   assert.equal(await inBar(i,'document.getElementById("tabs").querySelectorAll("img").length'),0)
   assert.equal(await inBar(i,'(()=>{const box=id=>document.querySelector(id).getBoundingClientRect(),x=box(".active"),list=box("#tabs");return list.left<=x.left+1&&x.right<=list.right+1&&box("#new-tab").right<=innerWidth&&box("section").bottom===132})()'),true)
   assert.ok(lanes[i].targets.some(t=>t[0]==='prev-tab'))
 })
 await screen(1,'narrow')
 await both(i=>control(i,'next-tab'))
 await both(i=>at(i,base))
 await both(i=>control(i,'prev-tab'))
 await both(i=>at(i,START[i]))
 console.log('PASS narrow layout, safe titles, scrolling and visible selection')
 stage='practice routing and closing last tab'
 const menu=Menu.getApplicationMenu().items.find(t=>t.label==='File').submenu.items
 const testCommand=menu.find(t=>t.label==='Open typing test in both windows')
 testCommand.click()
 await both(i=>at(i,LAB[i]))
 assert.ok(lanes.every(l=>l.tabs.items.length===6&&l.text.enabled&&l.shiftRect===null))
 for(const i of [0,1]){
   const l=lanes[i]
   for(const tab of [...l.tabs.items])if(tab!==l.tab)l.tabs.close(tab.id)
 }
 await wait(()=>lanes.every(l=>l.tabs.items.length===1),'practice tabs alone')
 key(0,13);key(1,13)
 await both(i=>at(i,START[i]))
 assert.ok(lanes.every(l=>l.tabs.items.length===1&&l.text.enabled&&!l.text.selected))
 assert.ok(requests.every(list=>list.every(([url])=>!url.includes('unsolicited')&&!url.includes('insecure'))))
 assert.ok(lanes.every(l=>l.tabs.items.length<MAX_TABS))
 const dir=join(tmp,'Many Skydives')
 const logs=fs.readdirSync(dir).filter(s=>s.endsWith('.json')||s.endsWith('.jsonl')).map(s=>fs.readFileSync(join(dir,s),'utf8')).join('\n')
 assert.doesNotMatch(logs,/Cebu|Bohol|hotels\.invalid|flights\.invalid|nights=4|Reminder/)
 console.log('PASS practice pages open separately, last tab keeps window paired, no URL, title or field contents in diagnostics')
 stage='optional typing per window'
 const typingItem=Menu.getApplicationMenu().getMenuItemById('type-tabs-0')
 assert.ok(!typingItem.checked&&!lanes[0].tabs.continuous&&!lanes[1].tabs.continuous)
 typingItem.click()
 assert.ok(typingItem.checked&&lanes[0].tabs.continuous&&!lanes[1].tabs.continuous)
 await both(i=>tap(i,'#website'))
 type(0,'flights.invalid');type(1,'hotels.invalid')
 type(0,'',36);type(1,'',36)
 await Promise.all([at(0,base),at(1,hotel)])
 await both(i=>tap(i,'#result'))
 await both(i=>at(i,base+'result'))
 assert.ok(lanes[0].text.enabled&&!lanes[0].text.selected&&!lanes[1].text.enabled)
 type(0,'blocked until click')
 await idle()
 assert.equal(await inPage(0,'document.getElementById("place").value'),'')
 await tap(0,'#place');type(0,'flight choice')
 await idle()
 assert.equal(await inPage(0,'document.getElementById("place").value'),'flight choice')
 await inBar(0,'document.getElementById("typing").click()')
 await wait(()=>!typingItem.checked&&!lanes[0].tabs.continuous,'disable across tabs')
 assert.ok(lanes[0].tabs.items.every(t=>!t.text.enabled&&!t.text.selected))
 console.log('PASS optional typing stays local, requires a fresh click, and revokes access on hidden tabs')
 stage='held input and navigation isolation'
 const [a,b]=lanes
 send(0,1,0,70,70)
 send(1,1,1,80,80)
 await wait(()=>lanes.every(l=>l.pointer.held),'two pointer holds')
 key(0,18)
 await wait(()=>a.pointer.ready&&a.tabs.index()===0&&!a.pointer.held,'release only A')
 assert.ok(b.pointer.held)
 send(1,3,1,80,80)
 await wait(()=>!b.pointer.held,'release B')
 const active=a.tab,peer=b.tab
 const other=a.tabs.items[1]
 await other.page.loadURL(base+'regular')
 await delay(100)
 assert.ok(a.tab===active&&b.tab===peer&&a.pointer.ready&&b.pointer.ready)
 await other.page.executeJavaScript('!!window.open("https://flights.invalid/unsolicited")')
 await delay(80)
 assert.equal(a.tabs.items.length,2)
 console.log('PASS only the switching pointer releases, background navigation cannot steal input or open pop-ups')
 stage='tab capacity'
 const first=a.tabs.items[0]
 for(let i=a.tabs.items.length;i<MAX_TABS;i++){
   const newTab=a.tabs.open()
   assert.equal(new Set(a.tabs.ids()).size,i+1)
   assert.equal(a.tab,newTab)
   assert.equal(other.page.getURL(),base+'regular')
   await wait(()=>a.pointer.ready&&a.tabs.index()===i,'additional tab '+i)
 }
 assert.equal(a.tabs.items.length,MAX_TABS)
 await control(0,'new-tab')
 assert.equal(a.tabs.items.length,MAX_TABS)
 assert.ok(a.notice.includes(String(MAX_TABS)))
 assert.equal(a.tabs.items[0],first)
 assert.ok(b.page===peer.page&&b.tabs.items.length===2)
 console.log('PASS tab limit preserves open pages and applies to one window only')
 if(SITE_LIMIT){
   stage='reserved website links'
   const pinned=a.tabs.ids()
   const firstTab=a.tabs.items[0]
   for(let i=MAX_TABS;i<SITE_LIMIT;i++){
     a.tabs.select(firstTab.id);await at(0,base)
     await tap(0,'#result');await at(0,base+'result')
     assert.equal(a.tabs.items.length,i+1)
     assert.deepEqual(a.tabs.ids().slice(0,MAX_TABS),pinned)
   }
   await tap(0,'#deeper')
   await wait(()=>a.notice.includes(String(SITE_LIMIT)),'site cap')
   assert.equal(a.tabs.items.length,SITE_LIMIT)
   assert.equal(a.page.getURL(),base+'result')
   assert.equal(b.tab,peer)
   demo.click()
   await wait(()=>a.top===DEMO_TOP,'demo at capacity')
   await control(0,'select-tab',a.tab.id)
   await inBar(0,'document.body.classList.contains("demo")')
   await wait(()=>inBar(0,'document.getElementById("tabCount").textContent.includes("'+SITE_LIMIT+'")'),'count in demo')
   await screen(0,'capacity')
   demo.click()
   await wait(()=>a.top===TOP,'setup after capacity')
   console.log('PASS two reserved website links, no forced closes, hard cap preserves source and peer')
 }
 stage='unsaved changes'
 await tap(1,'#place')
 await inPage(1,'window.addEventListener("beforeunload",e=>{e.preventDefault();e.returnValue=""});true')
 key(1,13)
 await idle()
 await wait(()=>b.tab!==peer||b.notice.includes('Unsaved'),'beforeunload')
 assert.equal(b.tab.id,peer.id)
 assert.ok(b.notice.includes('Unsaved'))
 key(1,13)
 await wait(()=>b.tabs.items.length===1,'explicit close confirmation')
 console.log('PASS unsaved page veto applies to a tab and a second explicit close discards it')
 assert.equal(gains,0);assert.equal(windows,2);assert.deepEqual(real,[[],[]])
 console.log('PASS no additional windows or macOS focus gains')
 clearTimeout(guard);finish(0)
}
app.whenReady().then(run).catch(fail)
