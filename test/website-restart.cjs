'use strict'
// Launch three ordinary Electron processes against one *throw-away* appData
// folder. Never use a user's profile, contact a real site or log cookie values.
const {join,resolve}=require('node:path'),fs=require('node:fs')
const os=require('node:os'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const packaged=process.argv.includes('--packaged')
const tmpBase=join(os.tmpdir(),'direct-site-test-')
if(!process.versions.electron){
 const dir=fs.mkdtempSync(tmpBase)
 try{
   fs.writeFileSync(join(dir,'test-only'),'fixture')
   for(const phase of ['create','reopen','verify-logout']){
     const args=[__filename,dir,phase]
     if(packaged)args.push('--packaged')
     execFileSync(require('electron'),args,{stdio:'inherit',timeout:25000})
     assert.ok(fs.existsSync(join(dir,phase+'.ok')),'Restart step failed '+phase)
   }
   console.log('PASS durable cookies and local storage are window-specific across process restarts')
 }finally{
   fs.rmSync(dir,{recursive:true,force:true})
 }
}else{
 const root=process.argv[2],phase=process.argv[3]
 assert.ok(root.startsWith(tmpBase)&&fs.realpathSync(root).startsWith(fs.realpathSync(os.tmpdir())+'/direct-site-test-'))
 assert.ok(['create','reopen','verify-logout'].includes(phase))
 assert.equal(fs.readFileSync(join(root,'test-only'),'utf8'),'fixture')
 const {app,session}=require('electron')
 app.setPath('appData',root)
 app.setPath('userData',root)
 app.setPath('sessionData',root)
 app.dock?.hide()
 app.enableSandbox()
 const dir=packaged?'../build/Direct Browser.app/Contents/Resources/app':
   '../app'
 const load=file=>require(resolve(__dirname,dir,file))
 const {start}=load('main.cjs'),storage=load('website-data.cjs')
 const owners=load('owners.cjs')
 owners.ids=async()=>[]
 owners.mapped=async()=>[0,0]
 let focus=0
 const bail=e=>{console.error('Failed fixture step',phase,e?.message||'');app.exit(1)}
 process.on('uncaughtException',bail)
 process.on('unhandledRejection',bail)
 app.on('browser-window-created',(_e,w)=>{w.show=()=>{}})
 app.on('browser-window-focus',()=>focus++)
 const url='https://storage-check.invalid/'
 const sessions=[]
 app.whenReady().then(()=>{
   for(const id of [0,1]){
     const ses=storage.profile(session,id)
     assert.ok(ses.isPersistent())
     assert.ok(fs.realpathSync(ses.getStoragePath()).startsWith(fs.realpathSync(root)+'/'))
     sessions.push(ses)
     ses.protocol.handle('https',()=>new Response('<!doctype html><title>Storage fixture</title>',{headers:{'content-type':'text/html'}}))
     ses.protocol.handle('http',()=>new Response('',{status:403}))
   }
 })
 const ignore=()=>{}
 const lanes=start({stop:ignore,scope:ignore,inset:ignore,paint:ignore,attach:ignore,pair:ignore,pull:ignore,coverage:()=>[0,0]})
 async function run(){
   const wait=async check=>{
     const limit=Date.now()+8000
     while(!check()){
       if(Date.now()>limit)throw new Error('Window did not become ready')
       await new Promise(done=>setTimeout(done,20))
     }
   }
   await wait(()=>lanes.length===2&&lanes.every(l=>l.pointer.ready))
   assert.notEqual(sessions[0].getStoragePath(),sessions[1].getStoragePath())
   for(const l of lanes)l.tabs.go(url)
   await wait(()=>lanes.every(l=>l.pointer.ready&&l.page.getURL()===url))
   for(const l of lanes){
     const ses=sessions[l.id],page=l.page
     assert.equal(page.session,ses)
     assert.equal(l.win.webContents.session.isPersistent(),false)
     const value=l.id?'island-two':'island-one'
     const expected=phase==='reopen'||(phase==='verify-logout'&&l.id===1)
     // Only read named, non-sensitive fixture values at the isolated test host.
     const cookiePresent=async()=>{
       const rows=await ses.cookies.get({url,name:'test_http_only'})
       return rows.length===1&&rows[0].value===value&&rows[0].secure&&rows[0].httpOnly&&!rows[0].session
     }
     const sees=()=>page.executeJavaScript('document.cookie.split("; ").includes("test_choice='+value+'")')
     const stored=()=>page.executeJavaScript('localStorage.getItem("test_shelf")==="'+value+'"')
     assert.ok(await page.executeJavaScript('!document.cookie.includes("test_temporary=")&&sessionStorage.getItem("test_tab")===null'))
     assert.equal(await cookiePresent(),expected)
     assert.equal(await sees(),expected)
     assert.equal(await stored(),expected)
     assert.ok(await page.executeJavaScript('!document.cookie.includes("test_http_only")'))
     if(phase==='create'){
       await page.executeJavaScript('document.cookie="test_temporary=visit; Secure; Path=/";sessionStorage.setItem("test_tab","temporary");true')
       assert.ok(await page.executeJavaScript('document.cookie.includes("test_temporary=visit")&&sessionStorage.getItem("test_tab")==="temporary"'))
       await ses.cookies.set({url,name:'test_http_only',value,secure:true,httpOnly:true,sameSite:'lax',expirationDate:Date.now()/1000+7200})
       await page.executeJavaScript('document.cookie="test_choice='+value+'; Secure; SameSite=Lax; Path=/; Max-Age=7200";localStorage.setItem("test_shelf","'+value+'");true')
       assert.ok(await cookiePresent()&&await sees()&&await stored())
     }else if(phase==='reopen'&&l.id===0){
       await ses.cookies.remove(url,'test_http_only')
       await page.executeJavaScript('document.cookie="test_choice=; Secure; Path=/; Max-Age=0";localStorage.removeItem("test_shelf");true')
       assert.ok(!await cookiePresent()&&!await sees()&&!await stored())
     }
   }
   assert.equal(focus,0)
   console.log('PASS',phase,'isolated HTTPS fixture, two separate stores, zero foreground windows')
   fs.writeFileSync(join(root,phase+'.ok'),'pass')
   app.quit()
 }
 app.whenReady().then(run).catch(bail)
}
