const assert=require('node:assert/strict'),fs=require('node:fs')
const s=fs.readFileSync(process.argv[2],'utf8')
const e=(tag,attrs={},kids=[])=>({tag,...attrs,dataset:{},children:[kids].flat(),classList:{add(){}},appendChild(x){this.children.push(x)},prepend(x){this.children.unshift(x)},replaceChildren(...t){this.children=t},get childElementCount(){return this.children.length},setAttribute(k,v){this[k]=v},value:'',addEventListener(k,f){this[k]=f},dispatchEvent(x){this[x.type]()},querySelector(){return this.children.find(a=>a.tag==='input')},replaceWith(page){this.replaced=page}})
const node=(name,kids=[])=>({name,title:name,children:kids})
const make=names=>({children:{admin:node('admin',[node('system',[node('package-manager')]),node('logout'),node('services',names.map(i=>node(i)))])}})
let tree=make(['oldplugin'])
const ui={menu:{getChildren:n=>n.children,load:async()=>tree}}
const dirs=new Map([['apps',new Map()],['settings',new Map()]]),pages=new Map()
const env={E:e,text:String,_:String,card:x=>e('section'),L:{url:(...a)=>'/'+a.join('/')},ui,document:{createElementNS:(_,tag)=>e(tag)},pages,directories:dirs}
const {directory,renewMenu}=new Function(...Object.keys(env),'let tree;'+s.slice(s.indexOf('function directory('),s.indexOf('// Only use the existing'))+s.slice(s.indexOf('async function renewMenu'),s.indexOf('const keyOf='))+';return {directory,renewMenu}')(...Object.values(env))
;(async()=>{
for(const [k,links] of dirs){const page=directory(tree,k,links);pages.set(k,page);assert(links.has('services/oldplugin'));assert(!links.has('logout/logout'));page.querySelector().value='plugin'}
const old=pages.get('apps');old.isConnected=true
tree=make(['newplugin']);await renewMenu()
assert.equal(old.replaced,pages.get('apps'))
for(const [k,links] of dirs){assert(!links.has('services/oldplugin'));assert.equal(links.get('services/newplugin').href,'/admin/services/newplugin');assert.equal(pages.get(k).querySelector().value,'plugin');assert(!links.has('https://example.invalid'))}
tree=make([]);await renewMenu()
for(const map of dirs.values())assert(!map.has('services/newplugin'))
console.log('PASS: both menus, add/remove, cache refresh, search retention, logout exclusion, unknown route')
})()
