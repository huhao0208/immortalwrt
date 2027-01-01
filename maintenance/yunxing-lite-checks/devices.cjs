const assert=require('node:assert/strict')
const src=require('node:fs').readFileSync('maintenance/yunxing-lite/files/www/luci-static/resources/view/yunxing-lite.js','utf8')
const special='<b title="合成设备">'+ '超长标识'.repeat(500)+'</b>&lt;模拟&gt;'
const E=(tag,a={},kids=[])=>({tag,...a,children:[kids].flat(),value:'',classList:{add(){}},
get textContent(){return this.children.map(n=>typeof n==='string'?n:n.textContent).join('')},set textContent(s){this.children=[s]},
get firstChild(){return this.children[0]},get lastChild(){return this.children.at(-1)},
appendChild(n){this.children.push(n)},append(...n){this.children.push(...n)},replaceChildren(...ns){this.children=ns},
insertBefore(n,r){this.children.splice(this.children.indexOf(r),0,n)},setAttribute(k,v){this[k]=v},addEventListener(t,f){this[t]=f}})
function all(n){return [n,...(n.children||[]).filter(n=>n?.tag).flatMap(all)]}
const groups=(p,c)=>all(p).filter(n=>n.class===c)
const tags=(p,t)=>all(p).filter(n=>n.tag===t)
const tree={children:{admin:{children:{services:{children:{nlbw:{satisfied:true}}}}}}}
async function scenario(count){
let now=100000,batch=0,broken=false
const leases=Array.from({length:count},(_,i)=>({hostname:i===count-1?special:'TestHost-'+String(i).padStart(3,'0'),ipaddr:'192.0.2.'+(i+1),macaddr:'02:AC:00:00:00:'+i.toString(16).padStart(2,'0').toUpperCase()}))
const env={E,Date:{now:()=>now},document:{createTextNode:s=>({tag:'#text',textContent:s}),addEventListener(){}},
rpc:{declare:({method})=>async()=>{assert.equal(method,'getDHCPLeases');return broken?null:{dhcp_leases:structuredClone(leases)}}},
fs:{exec_direct:async()=>({columns:['mac','rx_bytes','tx_bytes'],data:leases.map((d,i)=>[d.macaddr.toLowerCase(),(count-i)*100000*batch,(i+1)*200000*batch])})},
L:{url:(...p)=>'/'+p.join('/'),resolveDefault:(p,d)=>p.catch(()=>d)},ui:{menu:{load:async()=>tree}},poll:{active:()=>true}}
const api=new Function(...Object.keys(env),src.slice(0,src.indexOf('return view.extend('))+'return {home,clientView,fetch:async()=>{section="home";await updateClients();drawClients.get("devices")()}}')(...Object.values(env))
const home=api.home(tree),full=api.clientView(true)
const rows=()=>groups(full,'yx-row'),comp=()=>groups(home,'yx-device')
function query(q){const input=tags(full,'input')[0];input.value=q;input.input()}
await api.fetch()
assert.equal(comp().length,Math.min(5,count));assert.equal(rows().length,count)
assert.equal(tags(home,'a').find(a=>a.textContent==='查看全部').href,'/admin/status/yxhome?yx=devices')
assert(home.textContent.includes('已知 '+count+' 台'));assert(!home.textContent.includes('条租约'));assert(full.textContent.includes(count+' 条 IPv4 租约'))
assert(home.textContent.includes(count?'采样中':'暂无设备记录'));assert(full.textContent.includes(count?'采样中':'暂无租约'))
now+=30000;batch++;await api.fetch()
assert.equal(comp().length,Math.min(5,count));assert.equal(rows().length,count)
const sorted=leases.toReversed().map(d=>d.hostname)
assert.deepEqual(comp().map(n=>n.firstChild.textContent),sorted.slice(0,5))
assert.deepEqual(rows().map(n=>n.firstChild.textContent),sorted)
if(count){
for(const item of [comp()[0],rows()[0]]){assert.equal(item.firstChild.children.length,1);assert.deepEqual(item.firstChild.firstChild,{tag:'#text',textContent:special})}
for(const s of ['  超长标识  ',leases.at(-1).ipaddr,leases.at(-1).macaddr.toLowerCase()]){query(s);assert.equal(rows().length,1);assert.equal(rows()[0].firstChild.textContent,special)}
if(count>1){query('  teSThost-000 ');assert.equal(rows().length,1);assert.equal(rows()[0].firstChild.textContent,'TestHost-000')}
}
query('无此设备');assert.equal(rows().length,0);assert(full.textContent.includes('没有匹配的设备'))
assert.equal(comp().length,Math.min(5,count));query(' ');assert.equal(rows().length,count)
now+=5000;broken=true;await api.fetch()
for(const p of [home,full])assert(p.textContent.includes('暂时无法读取设备信息'))
assert.equal(comp().length,0);assert.equal(rows().length,0)
console.log('PASS',count,'leases, home',Math.min(5,count),'full',count)
}
;(async()=>{for(const n of [0,1,4,5,6,20,78])await scenario(n)})()
