'use strict'
const fs=require('node:fs')
const {join}=require('node:path')
const {LAB,START}=require('./typing.cjs')
const {DRAG}=require('./drag-check.cjs')
const served=new WeakSet()
function register(protocol){
 protocol.registerSchemesAsPrivileged([{scheme:'direct-check',privileges:{standard:true,secure:true}}])
}
function serve(ses,id){
 const proto=ses.protocol
 if(served.has(ses))return
 const data=fs.readFileSync(join(__dirname,'typing.html'),'utf8')
 const style=fs.readFileSync(join(__dirname,'typing.css'),'utf8')
 const start=fs.readFileSync(join(__dirname,'start.html'),'utf8').replaceAll('%SIDE%',id?'B':'A')
 const startStyle=fs.readFileSync(join(__dirname,'start.css'),'utf8')
 const drag=fs.readFileSync(join(__dirname,'drag.html'),'utf8').replaceAll('%SIDE%',id?'B':'A')
 const dragStyle=fs.readFileSync(join(__dirname,'drag.css'),'utf8')
 const dragCSS='direct-check://drag/drag.css'
 const startCSS='direct-check://start/start.css'
 const css='direct-check://typing/typing.css'
 const substitutions=id===0?['A','Flight search','Destination','Cebu 27','Blue Bay!']:
                             ['B','Dive enquiry','Dive site','Coral 84','Dawn Reef?']
 const html=data.replace(/%([0-4])%/g,(_,n)=>substitutions[Number(n)])
 proto.handle('direct-check',request=>{
   const page=request.url===LAB[id]||request.url===START[id]||request.url===DRAG[id]
   if(request.method!=='GET'||(!page&&request.url!==css&&request.url!==startCSS&&request.url!==dragCSS))return new Response(null,{status:404})
   const body=request.url===dragCSS?dragStyle:request.url===DRAG[id]?drag:
     request.url===startCSS?startStyle:request.url===START[id]?start:page?html:style
   return new Response(body,{headers:{
     'content-type':(page?'text/html':'text/css')+'; charset=utf-8',
     'cache-control':'no-store','x-content-type-options':'nosniff',
     'content-security-policy':"default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
   }})
 })
 served.add(ses)
}
module.exports={register,serve}
