const assert=require('node:assert/strict')
const src=require('node:fs').readFileSync('maintenance/yunxing-lite/files/www/luci-static/resources/view/yunxing-lite.js','utf8')
const E=(tag,a={},kids=[])=>({tag,...a,children:[kids].flat(),value:'',classList:{add(){}},
get textContent(){return this.children.map(n=>typeof n==='string'?n:n.textContent).join('')},set textContent(s){this.children=[s]},
get firstChild(){return this.children[0]},get lastChild(){return this.children.at(-1)},
appendChild(n){this.children.push(n)},append(...n){this.children.push(...n)},replaceChildren(...ns){this.children=ns},
insertBefore(n,r){this.children.splice(this.children.indexOf(r),0,n)},setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},addEventListener(t,f){this[t]=f}})
function all(n){return [n,...(n.children||[]).filter(n=>n?.tag).flatMap(all)]}
let now=100000,calls=0,traffic=0,active=true,delay=0,result,fail=false,callbacks={}
const actions=[]
let lamp
const mac=i=>'02:00:00:00:00:'+i.toString(16).padStart(2,'0')
const leases=[{macaddr:mac(0),hostname:'Test'},{macaddr:mac(0),hostname:'dup'}]
const reply=(kind='wifi5')=>({state:'ok',age:1,clients:[{macaddr:mac(0),kind,signal:-58},{macaddr:mac(1),ipaddr:'192.0.2.2',kind:'bond'}]})
const doc={hidden:false,createTextNode:s=>({tag:'#text',textContent:s}),addEventListener:(k,fn)=>{assert(!callbacks[k]);callbacks[k]=fn}}
const env={E,document:doc,Date:{now:()=>now},setTimeout:(fn,ms)=>{delay=ms;return fn},clearTimeout:()=>{delay=0},
rpc:{declare:()=>async()=>({dhcp_leases:structuredClone(leases)})},poll:{active:()=>active},
fs:{exec_direct:async(path,args,type)=>{
 if (path==='/usr/libexec/yx-lights') {
  actions.push([args,type]);return lamp()
 }
 if (path==='/usr/libexec/nlbwmon-action') {
  traffic++;return {columns:['mac','rx_bytes','tx_bytes'],data:[0,1].map(i=>[mac(i),1000*now,2000*now])}
 }
 calls++;assert.equal(path,'/usr/libexec/yx-access');assert.deepEqual(args,[]);assert.equal(type,'json')
 if(fail)throw Object.assign(new Error(),{name:'PermissionError'})
 return result
}},L:{resolveDefault:(p,d)=>p.catch(()=>d),url:()=>''},ui:{menu:{load:async()=>({children:{admin:{children:{services:{children:{nlbw:{satisfied:true}}}}}}})}}}
const api=new Function(...Object.keys(env),src.slice(0,src.indexOf('return view.extend('))+
 'return {privateIPv4,clientView, updateAccess,updateClients,section:k=>{if(section==="devices")closeNode();section=k;scheduleAccess()},deviceRows}')(...Object.values(env))
const home=api.clientView(false), full=api.clientView(true), rows=()=>all(full).filter(n=>n.class==='yx-row')
const select=all(full).find(n=>n.tag==='select')
;(async()=>{
 for(const count of [0,5,78]) {
  const ds=Array.from({length:count},(_,i)=>({macaddr:mac(i)}))
  assert.equal(api.deviceRows(ds,false).length,count)
 }
 const top=()=>all(home).filter(n=>n.class==='yx-device')
 api.section('home');await api.updateClients()
 assert.equal(calls,0);assert.equal(traffic,1);assert.equal(top().length,1)
 assert.match(home.textContent,/已知 1 台/);assert(!home.textContent.includes('dup'))
 result=reply()
 await Promise.all([api.updateAccess(),api.updateAccess()]);assert.equal(calls,1);assert.equal(delay,59000)
 assert.equal(top().length,2);assert.match(home.textContent,/共 2 台/);assert.match(home.textContent,/连接方式/)
 assert.match(top()[0].textContent,/小米 · 5 GHz/);assert.match(top()[1].textContent,/192\.0\.2\.2小米 · 有线聚合/)
 now+=10000;api.section('devices');await api.updateClients();await api.updateAccess()
 assert.equal(calls,1);assert.equal(delay,49000)
 assert.equal(rows().length,2);assert.match(full.textContent,/5 GHz  -58 dBm/);assert.match(full.textContent,/192\.0\.2\.2/)
 assert(!home.textContent.includes('dBm'))
 select.value='wifi5';select.change();assert.equal(rows().length,1)
 now+=48999;await api.updateAccess();assert.equal(calls,1);assert.equal(delay,1)
 now++;await api.updateAccess();assert.equal(calls,2);assert.equal(rows().length,1);assert.equal(select.value,'wifi5')
 select.value='';select.change();await api.updateClients();assert.match(rows()[1].textContent,/Mbps/)
 doc.hidden=true;callbacks.visibilitychange();active=false;now+=65000;doc.hidden=false;callbacks.visibilitychange()
 assert.equal(calls,2);assert(!full.textContent.includes('-58 dBm'));assert.equal(rows().length,2)
 active=true;result=reply('wifi24');await api.updateAccess();assert.equal(calls,3);assert.match(full.textContent,/2.4 GHz/)
 now+=60000;fail=true;await api.updateAccess()
 assert.equal(calls,4);assert.equal(rows().length,2);assert.match(full.textContent,/无权/);assert(!full.textContent.includes('-58 dBm'))
 assert(select.hidden);assert(rows().every(n=>!n.textContent.includes('未知')))
 now+=110000;await api.updateAccess();assert.equal(calls,4)
 now+=10000;fail=false;result={state:'unavailable'};await api.updateAccess();assert.match(full.textContent,/暂不可用/)
 assert.equal(delay,120000)
 now+=120000;result={state:'unavailable',retryIn:10};await api.updateAccess()
 assert.equal(delay,10000)
 const beforeRetry=calls
 now+=9999;await api.updateAccess();assert.equal(calls,beforeRetry)
 now++;result=reply();result.clients.push({...result.clients[0],kind:'wifi24'});await api.updateAccess()
 assert.equal(rows().length,2);assert(!full.textContent.includes('-58 dBm'))
 const n=calls;api.section('settings');now+=61000;await api.updateAccess();assert.equal(calls,n)
 api.section('devices');doc.hidden=true;await api.updateAccess();assert.equal(calls,n)
 api.section('home');await api.updateAccess();assert.equal(calls,n)
 doc.hidden=false;fail=true;await api.updateAccess()
 assert.equal(calls,n+1);assert.match(home.textContent,/无权/);assert.equal(top().length,2)
 assert(!home.textContent.includes('小米'));assert.match(home.textContent,/已知 2 台/)
 api.section('apps');now+=120000;await api.updateAccess();assert.equal(calls,n+1)
 let finish
 fail=false;result=new Promise(resolve=>{finish=resolve})
 api.section('devices');const loading=api.updateAccess()
 api.section('home');await api.updateAccess();assert.equal(calls,n+2)
 const many=Array.from({length:78},(_,i)=>({macaddr:mac(i),kind:'wifi24'}))
 finish({state:'ok',age:0,clients:many});await loading
 assert.equal(calls,n+2);assert.equal(delay,60000);assert.equal(top().length,5)
 assert.match(home.textContent,/共 78 台/);assert.match(home.textContent,/小米 · 2.4 GHz/)
 now+=60000;result={state:'ok',age:0,clients:[]};await api.updateAccess()
 assert.match(home.textContent,/共 1 台/);assert.match(home.textContent,/未识别/)
 console.log('PASS home totals, top five, cross-page TTL, background, retry and in-flight navigation')
 console.log('PASS static IP rates, de-dup, roam, TTL, filters, pause, background, unavailable, denied and retry')
 assert.equal(actions.length,0)
 now+=60000;api.section('devices');doc.hidden=true
 await checkNode()
 api.section('devices');now+=61000;doc.hidden=false
 result={state:'ok',age:0,clients:[{macaddr:mac(0),kind:'wifi24',network:'iot'},{macaddr:mac(1),kind:'wifi24',network:'main'},{macaddr:mac(2),kind:'wired'},{macaddr:mac(3),kind:'lan2',reachable:true}],unreachable:['192.168.3.9']}
 leases.push({macaddr:mac(4),ipaddr:'192.168.3.9'},{macaddr:mac(5)})
 await api.updateClients();await api.updateAccess()
 for(const [id,n,match] of [['iot',1,/物联网 Wi-Fi/],['main',1,/主 Wi-Fi/],['ethernet',2,/有线/],['online',3,/在线/],['offline',1,/疑似离线/],['pending',1,/待确认/],['recent',1,/近期活跃/]]){
  select.value=id;select.change();assert.equal(rows().length,n,id);assert.match(rows().map(r=>r.textContent).join(''),match)
 }
 console.log('PASS role and presence filters, wireless, wired, no lease-only online')
})()

async function checkNode() {
 const root=all(full).find(n=>n.class==='yx-node'), nodes=all(root)
 const summary=nodes.find(n=>n['aria-expanded']), details=nodes.find(n=>n.id==='yx-node-details')
 const bands=nodes.find(n=>n.class==='yx-node-bands').children, [wifi24,wifi5,wifi6,bond]=bands
 const [status,ports]=nodes.filter(n=>n.role==='switch')
 const read=nodes.find(n=>n.class==='unstyled yx-light-read'), switches=nodes.find(n=>n.class==='yx-lights')
 const note=nodes.find(n=>n.class==='yx-light-note')
 const settings=nodes.find(n=>n.class==='yx-node-settings'), link=settings.firstChild
 for (const value of ['10.0.0.1','192.168.12.254','172.16.255.10','172.31.254.1']) assert(api.privateIPv4(value))
 for (const value of [null,123,['10.0.0.1'],'127.0.0.1','172.15.0.1','172.32.1.1','192.169.1.1','10.12.2.256',
  '10.0.01.1','10.0.0.1/','10.0.0.1@invalid','10.0.0.1:81','10.0.0.1\n','10.0.0.1?user=1','１０.0.0.1','10.0.0.0x2','10.1'])
  assert.equal(api.privateIPv4(value),false,'unexpected private IPv4')
 const lastAction=()=>actions.at(-1)[0][0]
 const node={model:'RD08',version:'1.1.123',uptimeSec:10512,uplink:'lan1',bands:['wifi24','wifi5']}
 const ok=(status,ports)=>({state:'ok',status,ports})
 const denied=()=>{throw Object.assign(new Error(),{name:'PermissionError'})}
 assert(root.hidden);assert.equal(actions.length,0)
 doc.hidden=false;result={...reply(),node}
 await api.updateAccess()
 assert(!root.hidden);assert(details.hidden);assert.equal(actions.length,0)
 assert.match(summary.textContent,/Wi-Fi 管理/);assert.match(details.textContent,/Wi-Fi 与接入设备/)
 assert.match(summary.textContent,/云星 Max.*有线 · LAN 1.*小米 BE6500 Pro.*接入 2 台/)
 lamp=()=>ok(0,1)
 await summary.click()
 assert.equal(summary['aria-expanded'],'true');assert(!details.hidden)
 assert.match(details.textContent,/固件 1.1.123 · 已运行 2 小时 55 分钟/)
 assert(!wifi24.hidden);assert(wifi24.disabled);assert.match(wifi24.textContent,/0 台/)
 assert(wifi6.hidden);assert.match(bond.textContent,/有线聚合 · 1 台/)
 assert.match(wifi24.textContent,/运行中/);assert.doesNotMatch(wifi5.textContent,/信道|MHz/)
 assert(settings.hidden);assert(!link.href)
 assert.deepEqual(actions,[[['get'],'json']]);assert.equal(status['aria-checked'],'false');assert.equal(ports['aria-checked'],'true')
 wifi5.click();assert.equal(select.value,'wifi5');assert.equal(rows().length,1)
 assert.equal(wifi5['aria-pressed'],'true');assert.match(rows()[0].textContent,/Test/)
 now+=60000;result.node={...node,uplink:undefined};await api.updateAccess();await api.updateClients()
 assert(!details.hidden);assert.equal(all(root).find(n=>n.role==='switch'),status)
 assert.equal(actions.length,1);assert.equal(select.value,'wifi5');assert(!summary.textContent.includes('LAN 1'))
 assert.match(summary.textContent,/上联待确认/)
 bond.click();assert.match(rows()[0].textContent,/192\.0\.2\.2/);bond.click();assert.equal(rows().length,2)

 const radios=[{band:'wifi24',channel:11,width:40},{band:'wifi5',channel:64,width:160}]
 now+=60000;result.node={...node,radios,managementIPv4:'192.168.34.10'};await api.updateAccess()
 assert.equal(actions.length,1);assert.match(wifi24.textContent,/2.4 GHz运行中0 台信道 11 · 带宽 40 MHz/)
 assert.match(wifi5.textContent,/5 GHz运行中1 台信道 64 · 带宽 160 MHz/)
 assert.equal(link.href,'http://192.168.34.10/');assert.equal(link.target,'_blank');assert.equal(link.rel,'noopener noreferrer')
 assert(!settings.hidden);assert.match(settings.textContent,/小米原厂设置.*需登录小米/)
 link.click({preventDefault:()=>assert.fail('valid link cancelled')})
 wifi5.click();assert.equal(select.value,'wifi5');assert.equal(rows().length,1)
 now+=60000
 let prevented=0
 for(const ev of ['click','auxclick']) link[ev]({preventDefault:()=>prevented++})
 assert.equal(prevented,2)
 const next={...result,node:{...node,radios:[...radios,{band:'wifi5',channel:36,width:80}],managementIPv4:'10.1.2.3/'}}
 const loading=api.updateAccess()
 assert(settings.hidden);assert(!link.href);assert(nodes.find(n=>n.class==='yx-node-bands').hidden)
 assert.doesNotMatch(summary.textContent,/LAN|接入 [0-9]/);assert(!details.hidden);assert(!select.textContent.includes(' · '))
 await loading
 assert.equal(select.value,'wifi5');assert(!settings.hidden);wifi5.click()
 result=next;now+=60000;await api.updateAccess()
 assert.doesNotMatch(wifi5.textContent,/信道|MHz/);assert(settings.hidden);assert(!link.href)
 now+=60000;result.node={...node,bands:['wifi24'],radios:[{band:'wifi24',channel:-1,width:123},radios[1]]}
 await api.updateAccess()
 assert.doesNotMatch(wifi24.textContent,/信道|MHz/);assert.doesNotMatch(wifi5.textContent,/运行中|关闭|信道|MHz/)
 assert.equal(actions.length,1)
 // Static mobile layout contract. Browser sizing is verified independently.
 const css=require('node:fs').readFileSync('maintenance/yunxing-lite/files/www/luci-static/yunxing-lite/style.css','utf8')
 assert.match(css,/\.yx-node-bands\{[^}]*grid-template-columns:minmax\(0,1fr\)/)
 assert.match(css,/\.yx-node-bands small\{[^}]*grid-column:1\/-1/)
 assert.match(css,/@media\(max-width:760px\)\{[^@]*#yx-node-details\{grid-template-columns:minmax\(0,1fr\)/)
 assert.match(css,/@media\(max-width:590px\)\{[^@]*\.yx-node-bands button\.unstyled\{min-height:44px/)
 console.log('PASS band telemetry, conflict, unknown uplink, private settings link, expiry, static mobile layout')

 let done
 lamp=()=>new Promise(resolve=>{done=resolve})
 const write=status.click();await ports.click();await read.click()
 assert.equal(lastAction(),'status-on');assert.equal(actions.length,2);assert.equal(status['aria-disabled'],'true')
 assert.equal(status['aria-checked'],'false')
 done(ok(1,1));await write;assert.equal(status['aria-checked'],'true');assert.equal(ports['aria-disabled'],'false')
 lamp=()=>ok(1,1);await ports.click()
 assert.equal(lastAction(),'ports-off');assert(switches.hidden);assert.match(note.textContent,/未能确认/)
 lamp=()=>ok(1,0);await read.click();assert(!switches.hidden);assert.equal(ports['aria-checked'],'false')
 lamp=denied;await ports.click();assert.equal(lastAction(),'ports-on');assert(switches.hidden);assert.match(note.textContent,/无权.*重新登录/)
 for (const [state,reason] of [['busy',/其他操作/],['unavailable',/暂时/],['schedule',/定时/],['conflict',/变化/],['unconfirmed',/确认/]]) {
  lamp=()=>({state});await read.click();assert(switches.hidden);assert.match(note.textContent,reason)
 }
 await summary.click();lamp=denied;await summary.click()
 assert.match(note.textContent,/无权.*重新登录/);assert(switches.hidden);assert.equal(lastAction(),'get')
 lamp=()=>ok(1,1);await read.click();assert(!switches.hidden)
 lamp=()=>new Promise(resolve=>{done=resolve})
 const previous=status.click();await summary.click()
 assert(details.hidden);assert.equal(lastAction(),'status-off')
 lamp=()=>ok(1,0)
 const reopened=summary.click();done(ok(0,1));await previous;await reopened
 assert.equal(lastAction(),'get');assert.equal(status['aria-checked'],'true');assert.equal(ports['aria-checked'],'false')

 now+=60000;const total=actions.length;await ports.click();assert.equal(total,actions.length)
 result={...result,age:60};await api.updateAccess()
 assert(root.hidden);assert(details.hidden);assert.equal(rows().length,2)
 now+=120000;result={state:'ok',age:0,node,clients:[]};await api.updateAccess()
 assert(!root.hidden);assert.match(summary.textContent,/接入 0 台/);assert(!wifi5.hidden);assert(wifi5.disabled);assert(bond.hidden)
 lamp=()=>new Promise(resolve=>{done=resolve})
 const opening=summary.click();api.section('home');done(ok(1,1));await opening
 assert(details.hidden);assert(switches.hidden);assert.equal(note.textContent,'')
 assert(actions.every(([args,type])=>args.length===1 && /^(get|(status|ports)-(on|off))$/.test(args[0]) && type==='json'))
 console.log('PASS AP topology, empty bands, filters, light readback, denial, errors, stale state, rapid clicks, close and navigation')
}
