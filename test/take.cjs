'use strict'
// Read an optional local rehearsal movie without extracting, uploading or
// retaining media. Only print technical metadata and the loudest audio level.
const {execFileSync,spawnSync}=require('node:child_process')
const {realpathSync,statSync}=require('node:fs')
function probe(file){
 const path=realpathSync(file)
 if(!statSync(path).isFile())throw Error('Choose a local movie.')
 const run=(bin,args)=>execFileSync(bin,args,{encoding:'utf8',maxBuffer:1024*1024,timeout:120000,stdio:['ignore','pipe','pipe']})
 const {format,streams}=JSON.parse(run('ffprobe',['-v','error','-protocol_whitelist','file','-show_entries','format=duration:stream=index,codec_type,channels','-of','json','-i',path]))
 const audio=streams.filter(s=>s.codec_type==='audio')
 const levels=audio.map(a=>{
   const report=spawnSync('ffmpeg',['-nostdin','-nostats','-hide_banner','-protocol_whitelist','file','-v','info','-i',path,
     '-map','0:'+a.index,'-vn','-af','astats=measure_perchannel=none:measure_overall=Peak_level','-f','null','-'],
     {timeout:120000,encoding:'utf8',maxBuffer:1024*1024,stdio:['ignore','ignore','pipe']})
   if(report.status!==0)throw Error('Audio could not be decoded')
   const last=[...report.stderr.matchAll(/^\[Parsed_astats_.*?\] Peak level dB: (-?\d+\.?\d*|-inf)/gm)].at(-1)
   const peak=Number(last?.[1])
   return {channels:a.channels,peakDb:Number.isFinite(peak)?Number(peak.toFixed(2)):null}
 })
 return {seconds:Number(format.duration)||0,hasVideo:streams.some(s=>s.codec_type==='video'),levels}
}
function describe(data){
 const items=[data.seconds.toFixed(2)+' s · '+(data.hasVideo?'video present':'no video')+' · '+data.levels.length+' audio track(s)']
 data.levels.forEach((l,i)=>items.push('Track '+(i+1)+' · '+l.channels+' channel(s) · '+(l.peakDb===null?'no signal detected':'peak '+l.peakDb+' dBFS')))
 const ok=data.hasVideo&&data.levels.some(l=>l.peakDb!==null&&l.peakDb>=-50)
 if(!data.hasVideo)items.push('Check the video source.')
 if(!data.levels.length)items.push('No audio track. Enable system or application audio in the recorder and repeat the test.')
 else if(!ok&&data.hasVideo)items.push('The signal is very low or absent. Check the audio source and record another sample.')
 else items.push('Listen for both instruments and one independent release. Levels alone cannot confirm the mix.')
 return {ok,lines:items}
}
module.exports={probe,describe}
if(require.main===module){
 try{
   if(process.argv.length!==3)throw Error('Usage')
   const d=describe(probe(process.argv[2]))
   console.log(d.lines.join('\n'))
   if(!d.ok)process.exitCode=2
 }catch{console.error('Use node test/take.cjs "/path/to/movie.mov" with a readable local movie and ffprobe and ffmpeg installed.');process.exitCode=1}
}
