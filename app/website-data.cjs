'use strict'
const {join}=require('node:path')
const {mkdirSync}=require('node:fs')

// Storage belongs to the browser letter. Re-pairing input, opening a tab or
// moving a window never moves a website login to a different partition.
const names=Object.freeze(['persist:direct-page-a','persist:direct-page-b'])
function configure(app,store){
 const folder=join(store,'Website Data')
 mkdirSync(folder,{recursive:true,mode:0o700})
 app.setPath('sessionData',folder)
}
function profile(session,id){
 if(id!==0&&id!==1)throw new RangeError('Unknown Direct Browser window')
 return session.fromPartition(names[id],{cache:false})
}
// Chromium owns cookies, their expiry and their normal write-on-quit path.
// No cookie values or website credentials are read by the application.
function flush(sessions){
 for(const ses of sessions)ses.flushStorageData()
}
module.exports={configure,profile,flush}
