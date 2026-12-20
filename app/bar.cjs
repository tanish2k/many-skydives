'use strict'
const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('directBrowserBar',{
  press:(action,value)=>ipcRenderer.send('toolbar-press',action,value),
  report:callback=>ipcRenderer.on('display',(_e,state)=>callback(state)),
  listen:callback=>ipcRenderer.on('address-focus',()=>callback())
})
