'use strict'
const HOME='https://playtime.sh/vayu'
const isSecure=raw=>{
  try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<8192}
  catch{return false}
}
function address(raw){
  const v=typeof raw==='string'?raw.trim():''
  if(!v||v.length>4096||/[\x00-\x20\\]/.test(v))return ''
  const normalized=/^[a-z][a-z\d.+-]*:/i.test(v)?v:'https://'+v
  return isSecure(normalized)?new URL(normalized).href:''
}
function instrument(url){
  if(!isSecure(url))return false
  const u=new URL(url)
  return !u.port&&['playtime.sh','www.playtime.sh'].includes(u.hostname)&&/^\/vayu\/?$/.test(u.pathname)
}
function sandbox(ses){
  ses.setPermissionRequestHandler((_wc,_perm,done)=>done(false))
  ses.setPermissionCheckHandler(()=>false)
  ses.setDevicePermissionHandler(()=>false)
  ses.setDisplayMediaRequestHandler((_request,callback)=>callback({}))
  ses.on('will-download',event=>event.preventDefault())
}
module.exports={address,isSecure,instrument,sandbox,HOME}
