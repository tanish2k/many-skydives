'use strict'
const {app}=require('electron')
const {start}=require('./main.cjs')
app.setName('Direct Browser')
app.enableSandbox()
// Set up the research build's own single-instance lock before opening a page.
const directory=require('node:path').join(app.getPath('appData'),'Many Skydives')
require('node:fs').mkdirSync(directory,{recursive:true,mode:0o700})
app.setPath('userData',directory)
if(!app.requestSingleInstanceLock())app.quit()
else start(require('./Input.node'))
