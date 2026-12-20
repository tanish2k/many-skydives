'use strict'
// A press inside a known viewport may assign a pair exactly once. Scope each
// later event by PID including an up received over a different window.
function resolve(packet,profiles,reversed,awaiting,canPair){
 const pid=packet[1],kind=packet[2],hit=packet[10]
 const index=profiles.indexOf(pid)
 if(pid<=0||index<0)return null
 const press=kind===1||kind===6
 const choose=awaiting&&canPair&&press&&(hit===0||hit===1)
 if(choose)reversed=hit!==index
 const lane=reversed?1-index:index
 const a=packet.slice(0,10)
 a[0]=lane
 a[3]=packet[11+2*lane];a[4]=packet[12+2*lane]
 return {lane,choose,reversed,packet:a,wrong:press&&hit!==lane,hit}
}
// Both VĀYU windows have the same playable surface. If the owner's drag
// arrives over the peer, preserve that source's relative viewport position.
// A press, hover, wheel or release is never projected. No guessed path.
function stageDrag(sample,r,local,peer,enabled){
 const raw=r.packet
 if(!enabled||raw[2]!==2||r.hit!==1-r.lane||!local||!peer)return raw
 const p=local.pointer,q=peer.pointer
 if(!p.ready||!q.ready||!p.pid||p.pid!==raw[1]||p.button!=='left'||!local.touch||!peer.touch)return raw
 const web=local.web
 if(!web.held||web.type!=='touch'||web.surface!=='Stage')return raw
 const x=sample[11+2*r.hit],y=sample[12+2*r.hit]
 if(!q.valid(x,y)||p.width<=0||p.height<=0)return raw
 const projected=raw.slice()
 projected[3]=x*p.width/q.width
 projected[4]=y*p.height/q.height
 projected[10]=true
 return projected
}
module.exports={resolve,stageDrag}
