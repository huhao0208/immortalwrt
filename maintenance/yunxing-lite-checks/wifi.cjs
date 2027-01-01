const assert=require('node:assert/strict')
const src=require('node:fs').readFileSync('maintenance/yunxing-lite/files/www/luci-static/resources/view/yunxing-lite.js','utf8')
const E=(tag,a={},kids=[])=>({tag,...a,isConnected:true,children:[kids].flat(),append(...ns){this.children.push(...ns)},appendChild(n){this.append(n)},replaceChildren(...ns){this.children=ns},addEventListener(t,f){this[t]=f},focus(){},get textContent(){return this.children.map(n=>typeof n==='string'?n:n.textContent).join('')}})
const all=n=>[n,...n.children.filter(c=>c.tag).flatMap(all)]
const data={state:'ok',wifi24:{disabled:'1',name:'sample',iotDisabled:'0',power:'min',width:'0',channel:'2',channels:[1,2]},wifi5:{disabled:'0',name:'demo',iotDisabled:'0',power:'max',width:'0',channel:'64',channels:[36,64]}}
let reads=0,dirty=false,init
const calls=[]
const env={E,clearTimeout(){},window:{confirm:()=>false},L:{url:()=>'/admin/yxchange',env:{token:'fixture'}},fetch:async(u,{body})=>{const op=body.get('op');calls.push(op);return {ok:true,json:async()=>({state:op==='status'?'idle':'checked'})}},document:{createTextNode:String},rpc:{declare(){}},setTimeout:f=>init=f,fs:{exec_direct:async(p,a,t)=>{assert.equal(p,'/usr/libexec/yx-wifi-info');assert.deepEqual(a,[]);assert.equal(t,'json');reads++;return structuredClone(data)}}}
const create=new Function(...Object.keys(env),src.split('return view.extend(')[0]+'return xiaomiPage')(...Object.values(env))
;(async()=>{
const page=create(E('a'),v=>dirty=v)
await init();await new Promise(resolve=>setImmediate(resolve))
const nodes=all(page), inputs=nodes.filter(n=>n.tag==='input')
assert.equal(inputs.length,4);assert(inputs[1].readonly&&inputs[3].readonly);assert.equal(nodes.filter(n=>n.class==='unstyled yx-eye').length,2);assert.equal(reads,1)
const btn=nodes.find(n=>n.textContent==='校验并预览'),grid=nodes.find(n=>n.class==='yx-wifi-grid')
inputs[0].value='中'.repeat(11);grid.input();assert(dirty)
await btn.click();assert.equal(reads,1);assert.match(page.textContent,/32 字节/)
inputs[0].value='new';grid.input();await btn.click()
assert.equal(reads,2);assert.match(page.textContent,/sample → new/);assert.match(page.textContent,/未应用/)
await all(page).find(n=>n.textContent==='保存并应用').click()
assert.deepEqual(calls,['status','check'])
data.wifi5.power='mid';await btn.click();assert.match(page.textContent,/已改变/);assert(!page.textContent.includes('sample → new'))
const connect=nodes.find(n=>n.textContent==='核验并连接')
env.window.confirm=()=>true
for(const [state,hint] of [['changed','原配对已保留'],['firmware','型号或固件版本尚未适配'],['mode','仅支持有线中继'],['unpaired','本机没有配对资料'],['combined','MLO']]){
 data.state=state;await connect.click();assert(page.textContent.includes(hint))
}
data.state='ok';await connect.click();assert(page.textContent.includes('已连接'))
assert(!calls.some(op=>op==='apply'))
console.log('PASS Wi-Fi isolated read, input validation, draft, diff, stale configuration')
})()

async function viewerTest() {
 const handlers={}
 const events={addEventListener:(k,f)=>handlers[k]=f,removeEventListener:k=>delete handlers[k]}
 let expire,done,delay
 const env={E,document:events,window:events,L:{url:()=>'/admin/yxwifi',env:{token:'fixture'}},
  fetch:()=>new Promise(resolve=>done=()=>resolve({ok:true,json:async()=>({value:'synthetic'})})),
  setTimeout:(f,ms)=>{expire=f;delay=ms},clearTimeout:()=>{expire=null}}
 const viewer=new Function(...Object.keys(env),src.slice(src.indexOf('function wifiViewer()'),src.indexOf('function xiaomiPage('))+'return wifiViewer()')(...Object.values(env))
 const [input,eye]=viewer.field('wifi24').children[1].children
 input.isConnected=true
 eye.setAttribute=(k,v)=>eye[k]=v
 let pending=eye.click();done();await pending
 assert.equal(input.value,'synthetic');assert.equal(delay,15000);expire();assert.equal(input.value,'')
 for(const e of ['blur','pagehide','visibilitychange']){
  pending=eye.click();handlers[e]();done();await pending;assert.equal(input.value,'')
 }
 console.log('PASS 15s expiry, hidden, blur, pagehide and late replies')
}
viewerTest()

async function testPairing(){
 const api=[]
 const context={...env,window:{confirm:()=>false},setTimeout:()=>0,fetch:async(u,{body})=>{
  api.push(body.get('op'))
  return {ok:true,json:async()=>({state:'checked',id:'sample',fp:'a'.repeat(64),addr:'192.0.2.2'})}
 }}
 const createPage=new Function(...Object.keys(context),src.split('return view.extend(')[0]+'return xiaomiPage')(...Object.values(context))
 const page=createPage(E('a'),()=>{})
 const find=t=>all(page).find(n=>n.textContent===t && n.tag==='button')
 const field=all(page).find(n=>n.tag==='textarea')
 field.value='bad';await find('核验新设备').click();assert.equal(api.length,0)
 field.value='YX1|192.0.2.2|02:00:00:00:00:01|'+'a'.repeat(372)
 await find('核验新设备').click()
 await find('指纹一致，确认配对').click()
 assert.deepEqual(api,['prepare'])
 field.input()
 assert.equal(find('指纹一致，确认配对'),undefined)
 console.log('PASS pairing preview, cancellation, changed receipt')
}
testPairing()

async function testRadioLock(){
 for (const state of ['radio_busy','recovery_locked','reconcile','unconfirmed','mismatch','unexpected']){
  let load
  const context={...env,setTimeout:f=>load=f,fetch:async()=>({ok:true,json:async()=>({state})}),fs:{exec_direct:async()=>structuredClone(data)}}
  const factory=new Function(...Object.keys(context),src.split('return view.extend(')[0]+'return xiaomiPage')(...Object.values(context))
  const page=factory(E('a'),()=>{})
  load();await new Promise(resolve=>setImmediate(resolve))
  assert(page.textContent.includes('2.4 GHz 主 Wi-Fi'))
  assert(!page.textContent.includes('校验并预览'))
  assert(all(page).filter(n=>n.tag==='select').every(n=>n.disabled))
 }
 console.log('PASS vendor lock, pending recovery, isolation and unknown state read-only')
}
testRadioLock()

async function testSessionExpiry(){
 let init
 const context={...env,setTimeout:f=>init=f,fetch:async()=>({ok:false,status:403}),fs:{exec_direct:async()=>{throw Error('must not read after HTTP denial')}}}
 const make=new Function(...Object.keys(context),src.split('return view.extend(')[0]+'return xiaomiPage')(...Object.values(context))
 const page=make(E('a'),()=>{})
 init();await new Promise(resolve=>setImmediate(resolve))
 assert.match(page.textContent,/重新登录并核对结果/)
 assert(!page.textContent.includes('恢复原配置'))
 console.log('PASS login expired, no resend or recovery offered')
}
testSessionExpiry()

async function testAutoRecovery(){
 const flush=()=>new Promise(r=>setImmediate(r))
 function start(states){
  let event, timer,readable=true
  const log=[],doc={createTextNode:String,hidden:false,addEventListener:(k,f)=>event=f,removeEventListener:()=>event=null}
  const app={...env,document:doc,setTimeout:(f,ms)=>timer={f,ms},clearTimeout:()=>timer=null,
   fetch:async(u,{body})=>{
    log.push(body.get('op'))
    const state=states.shift()
    if(state==='lost')throw Error()
    return {ok:true,json:async()=>typeof state==='object'?state:{state,id:'simulation',left:60}}
   },
   fs:{exec_direct:async()=>readable?structuredClone(data):{state:'unavailable'}}}
  const make=new Function(...Object.keys(app),src.split('return view.extend(')[0]+'return xiaomiPage')(...Object.values(app))
  const page=make(E('a'),()=>{})
  return {page,log,visible:async v=>{doc.hidden=!v;event?.();await flush()},available:v=>readable=v,
   button:t=>all(page).find(n=>n.tag==='button'&&n.textContent===t),
   interval:()=>timer?.ms,tick:async()=>{const f=timer.f;timer=null;f();await flush()}}
 }
 const a=start(['ready','kept','kept'])
 await a.tick()
 await a.button('已验证连接，保留配置').click()
 assert.equal(a.interval(),800)
 await a.tick()
 assert(a.button('校验并预览'));assert.match(a.page.textContent,/已确认保留/)
 assert.deepEqual(a.log,['status','keep','status'])
 const b=start(['waiting','lost','lost','ready','restored','restored'])
 await b.tick();await b.tick();await b.tick()
 assert.equal(b.interval(),10000)
 await b.visible(false);assert.equal(b.interval(),undefined)
 await b.visible(true);await b.tick();await b.tick()
 assert.match(b.page.textContent,/已恢复原配置/);assert(b.button('校验并预览'))
 assert(b.log.every(op=>op==='status'))
 const stale=start(['waiting','lost','kept','kept'])
 await stale.tick();await stale.tick();await stale.tick()
 assert(stale.button('校验并预览'));assert(!stale.page.textContent.includes('已确认保留'))
 const undo=start([{state:'waiting',id:'simulation'},'busy'])
 await undo.tick();assert(!undo.button('恢复原配置'));assert(!undo.page.textContent.includes('undefined'))
 const changed=start(['waiting','kept',{state:'kept',id:'other'}])
 await changed.tick();await changed.tick();await changed.tick();assert(!changed.page.textContent.includes('已确认保留'))
 const foreign=start(['waiting','busy',{state:'kept',id:'other'},'idle'])
 await foreign.tick();await foreign.tick();await foreign.tick();await foreign.tick()
 assert(!foreign.page.textContent.includes('已确认保留'));assert(foreign.button('校验并预览'))
 const locked=start(['mismatch','mismatch','idle'])
 await locked.tick();assert(!locked.button('校验并预览'));assert.match(locked.page.textContent,/仅显示保存值/)
 await locked.tick();await locked.tick();assert(locked.button('校验并预览'))
 const slow=start(['waiting','busy','lost','lost','lost','ready'])
 for(let i=0;i<5;i++){await slow.tick();assert(slow.interval()<=10000)}
 await slow.tick();assert(slow.button('已验证连接，保留配置'));assert(slow.log.every(op=>op==='status'))
 const c=start(['idle'])
 await c.tick()
 const field=all(c.page).find(n=>n.tag==='input')
 field.value='unsaved';all(c.page).find(n=>n.class==='yx-wifi-grid').input()
 c.available(false);await c.button('校验并预览').click()
 c.available(true);await c.tick()
 assert.equal(field.value,'unsaved');assert.match(c.page.textContent,/草稿已保留/)
 assert.deepEqual(c.log,['status'])
 const d=start(['radio_busy','idle'])
 await d.tick();assert(!d.button('校验并预览'));await d.tick();assert(d.button('校验并预览'))
 const e=start(['idle','idle'])
 e.available(false);await e.tick();assert.equal(e.interval(),5000)
 e.page.clearWifi();assert.equal(e.interval(),undefined)
 console.log('PASS terminal readback, visibility, retry/backoff, no write replay, draft, lock and disposal')
}
testAutoRecovery()
