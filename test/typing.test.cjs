'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {LAB,isLab,allowed,fresh,stroke,routeText,interval}=require('../app/typing.cjs')
function fixture(id=0){
 return {id,win:{isDestroyed:()=>false,isVisible:()=>true,isMinimized:()=>false,isFocused:()=>false},
   page:{isDestroyed:()=>false,getURL:()=>LAB[id],debugger:{isAttached:()=>true}},
   pointer:{pid:31+id,ready:true},text:{...fresh(),enabled:true,selected:true}}
}
const input=(i=0,word='a',code=0,mods=0)=>[1-i,31+i,13,0,0,0,mods,code,0,0,1-i,0,0,0,0,-1,word]
test('only assigned practice pages and non-instrument HTTPS pages can accept general typing',()=>{
 assert.ok(isLab(LAB[0],0)&&isLab(LAB[1],1))
 assert.ok(allowed('https://example.invalid/search',1))
 for(const url of ['file:///tmp/test','http://example.com',LAB[1],LAB[0]+'?demo=1','direct-check://typing/a/b','https://playtime.sh/vayu','https://www.playtime.sh/vayu/?trial']){
    assert.equal(allowed(url,0),false)
 }
})
test('reject foreign, unpaired, unselected, stale, hidden and unavailable input',()=>{
 const good=fixture()
 assert.equal(routeText(good,input(1),true,0,1),null)
 assert.equal(routeText(good,input(0),false,0,1),null)
 assert.equal(routeText(good,input(),true,601,1),null)
 assert.equal(routeText(good,input(),true,NaN,1),null)
 for(const change of [l=>l.text.enabled=false,l=>l.loading=true,l=>l.text.selected=false,l=>l.pointer.ready=false,
    l=>l.win.isMinimized=()=>true,l=>l.win.isVisible=()=>false,l=>l.page.debugger.isAttached=()=>false,
    l=>l.page.getURL=()=>LAB[1],l=>l.fault='stopped',l=>l.page.isDestroyed=()=>true]){
   const lane=fixture();change(lane)
   assert.equal(routeText(lane,input(),true,0,1),null)
   assert.equal(lane.text.strokes,0)
 }
})
test('local editor commands avoid system shortcuts and pasteboard',()=>{
 assert.equal(stroke(0,4).calls[0][1].commands[0],'selectAll')
 assert.equal(stroke(48,8).calls[0][1].key,'Tab')
 for(const item of [[9,4],[12,4],[3,2],[13,4],[37,4],[0,0,'\x07'],[0,0,'a'.repeat(4097)]])assert.equal(stroke(...item),null)
 assert.equal(stroke(0,0,'久しぶり').calls[0][0],'Input.insertText')
})
test('text dispatch is origin-scoped when the other window owns both events, with no stored text',()=>{
 const a=fixture(0),b=fixture(1)
 const s='sample text for field 1'
 assert.equal(routeText(a,input(0,s),true,2,10).calls[0][1].text,s)
 assert.equal(routeText(b,input(1,'B'),true,3,13).calls[0][1].text,'B')
 assert.ok(!JSON.stringify(a.text).includes(s))
 assert.deepEqual([a.text.chunks,a.text.background,b.text.redirected,b.text.strokes],[1,1,1,1])
 assert.equal(routeText(a,input(0,'',9,4),true,2,14),null)
 assert.equal(a.text.clipboard,1)
})
test('a single edit or sequential edits do not qualify as overlapping spans',()=>{
 const a=fresh(),b=fresh()
 assert.equal(interval(a,b),0)
 a.firstChange=5;a.lastChange=25;b.firstChange=8;b.lastChange=8
 assert.equal(interval(a,b),0)
 b.lastChange=35;assert.equal(interval(a,b),17)
 b.firstChange=27;assert.equal(interval(a,b),0)
})
