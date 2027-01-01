const assert=require('node:assert/strict')
const src=require('node:fs').readFileSync('maintenance/yunxing-lite/files/www/luci-static/resources/view/yunxing-lite.js','utf8')
let root,focus,click,pop,ok=false
function all(n=root){return [n,...n.children.filter(i=>i&&i.tag).flatMap(i=>all(i))]}
const E=(tag,a={},kids=[])=>({tag,...a,href:a.href?new URL(a.href,location.href).href:undefined,children:[kids].flat(),value:'',dataset:{},classList:{add(){}},
get textContent(){return this.children.join('')}, get childElementCount(){return this.children.length}, get isConnected(){return all().includes(this)},
appendChild(n){this.children.push(n)},prepend(n){this.children.unshift(n)},replaceChildren(...ns){this.children=ns},replaceWith(n){assert.equal(this,root);root=n},
querySelector(sel){return all(this).find(n=>n.tag===sel.split('[')[0])},addEventListener(t,f){this[t]=f},dispatchEvent(ev){this[ev.type]()},
setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},hasAttribute(k){return k in this},closest(){return this},matches(s){return s==='.'+this.class},focus(opts){assert.equal(opts.preventScroll,true);focus=this}})
const location=new URL('https://mock.invalid/admin/status/yxhome?yx=apps')
const nav=['apps','settings'].map(key=>E('a',{href:location.origin+location.pathname+'?yx='+key}))
const window={scrollY:0,scrollTo(x,y){this.scrollY=y},history:{pushState(a,b,url){location.href=new URL(url,location.href).href}},addEventListener(t,f){pop=f},confirm:()=>ok}
const item=(name,children=[])=>({name,title:name,children})
const env={E,location,window,document:{createTextNode:String,createElementNS:(_,t)=>E(t),querySelectorAll:()=>nav,addEventListener(t,f){click=f}},rpc:{declare(){}},view:{extend:x=>x},_:String,L:{url:(...args)=>location.origin+'/'+args.join('/')},ui:{menu:{getChildren:n=>n.children,load:async()=>({children:{admin:item('admin',[item('services',[item('yxtraffic'),item('ddns')]),item('network',[item('srpolicy')]),item('system',[item('yxstorage')])])}})}},poll:{active:()=>true}}
const view=new Function(...Object.keys(env),src)(...Object.values(env))
const go=(target,ctrlKey=false)=>{let intercepted=false;click({target,button:0,ctrlKey,preventDefault(){intercepted=true}});assert.equal(intercepted,!ctrlKey)}
const input=()=>root.querySelector('input')
const search=q=>{input().value=q;input().input()}
const link=id=>all().find(n=>n.dataset.panel===id&&!n.hidden)
const back=()=>all().find(n=>n.class==='yx-back')
;(async()=>{
root=await view.render()
search('  DPi ')
const app=link('services/yxtraffic')
assert(app);assert(!link('system/yxstorage'));window.scrollY=377
go(app,true);assert.equal(window.scrollY,377)
go(app);assert.equal(window.scrollY,0);assert.equal(location.searchParams.get('detail'),'services/yxtraffic')
go(back());assert.equal(window.scrollY,377);assert.equal(focus,app);assert.equal(input().value,'  DPi ')
console.log('PASS Ctrl click, panel scroll, focus, query')
go(nav[1]);assert.equal(nav[1]['aria-current'],'page');assert.equal(nav[0]['aria-current'],undefined)
search('QoS');const rule=link('network/srpolicy');assert(rule);window.scrollY=512;go(rule)
root.querySelector('iframe').contentDocument={body:{classList:{contains:()=>true}}}
go(nav[0]);assert(back());assert.equal(location.searchParams.get('yx'),'settings')
go(back());assert(back());ok=true;go(back());assert.equal(window.scrollY,512);assert.equal(focus,rule)
go(nav[0]);assert.equal(input().value,'  DPi ');go(nav[1]);assert.equal(input().value,'QoS')
console.log('PASS settings focus restoration, modal cancel, independent queries, current tab')
go(rule);const panelURL=location.href;location.search='?yx=settings';pop();assert.equal(input().value,'QoS')
location.href=panelURL;pop();assert(back());location.search='?yx=settings&detail=services%2Fmissing';pop();assert(!back());assert.equal(input().value,'QoS')
console.log('PASS back/forward and nonexistent detail (native browser scroll restoration not simulated)')
})()
