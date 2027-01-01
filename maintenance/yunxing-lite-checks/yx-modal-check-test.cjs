const fs=require('fs'),assert=require('assert').strict
const read=file=>fs.readFileSync('maintenance/yunxing-lite/files/'+file,'utf8')
const login=read('usr/share/ucode/luci/template/themes/yunxing-lite/sysauth.ut')
const menu=read('www/luci-static/resources/yunxing-lite-menu.js')
const view=read('www/luci-static/resources/view/yunxing-lite.js')
function node(textContent=''){
 const handlers={}, attrs={}, cls=new Set()
 return {textContent,handlers,attrs,cls,classList:{add:s=>cls.add(s),contains:s=>cls.has(s)},setAttribute(k,v){attrs[k]=v},getAttribute:k=>attrs[k],removeAttribute(k){delete attrs[k]},addEventListener(k,f){(handlers[k]??=[]).push(f)},fire(k,props={}){const e={preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true},...props};(handlers[k]||[]).forEach(f=>f(e));return e},click(){this.clicked=(this.clicked||0)+1;this.fire('click')},focus(){this.focused=true}}
}
for(const fine of [true,false]){
 const p=node(),eye=node(),submit=node('登录'),win=node();p.type='password'
 const form=node();form.querySelector=s=>({'#luci_password':p,'.yx-eye':eye,'.yx-submit':submit})[s]
 new Function('window','document','matchMedia',login.split('<script>')[1].split('</script>')[0])(win,{querySelector:()=>form},()=>({matches:fine}))
 assert.equal(!!p.focused,fine);eye.click();assert.equal(p.type,'text');assert.equal(eye.attrs['aria-label'],'隐藏密码')
 assert(!form.fire('submit').prevented);assert.equal(p.type,'password');assert(submit.disabled);assert(form.fire('submit').prevented)
 win.fire('pageshow');assert(!submit.disabled);assert.equal(submit.textContent,'登录');eye.click();win.fire('pagehide');assert.equal(p.type,'password')
}
console.log('login OK')
const modal=node(),title=node('Session expired'),msg=node(),btn=node()
modal.querySelector=s=>s.endsWith('h4')?title:s.endsWith('.warning')?msg:btn
const doc={documentElement:{lang:'zh-CN'},querySelector:s=>s.startsWith('#modal')?modal:null}
let observer
class MO {constructor(fn){observer=fn} observe(){}}
new Function('baseclass','document','MutationObserver','ui','_',menu)({extend:o=>o},doc,MO,{menu:{load:async()=>({})}},s=>s).__init__()
assert.equal(title.textContent,'登录已过期');assert.equal(btn.tabIndex,0);assert.equal(btn.attrs.role,'button');observer()
for(const key of ['Enter',' ']){assert(btn.fire('keydown',{key}).prevented);btn.fire('keydown',{key,repeat:true})}
assert.equal(btn.clicked,2);modal.cls.clear();title.textContent='普通弹窗';observer();assert(!modal.attrs['aria-labelledby']);assert.equal(title.textContent,'普通弹窗')
console.log('expiry and ordinary modal reuse OK')
const scope=node(),action=node('终止'),prompt=[]
action.closest=s=>s==='tr'?{cells:[node('123')]}:action
let answer=false
const block=menu.slice(menu.indexOf("view.addEventListener('click',event=>{"),menu.indexOf('new MutationObserver(prepare)'))
new Function('view','window',block)(scope,{confirm:s=>{prompt.push(s);return answer}})
for(answer of [false,true]){
 const e=scope.fire('click',{target:action});assert.equal(!!e.stopped,!answer);assert.equal(!!e.prevented,!answer);assert(prompt.at(-1).includes('123'));assert(prompt.at(-1).includes('终止'))
}
const sum=node(),details={open:true,querySelector:()=>sum}
new Function('view',menu.slice(menu.indexOf("view.addEventListener('keydown',event=>{"),menu.indexOf('let frame=0;')))(scope)
scope.fire('keydown',{key:'Escape',target:{closest:()=>details}});assert(!details.open&&sum.focused)
console.log('process cancel/confirm/escape OK')
let shown,hidden=0,stored
const E=(tag,attrs,children)=>Object.assign(node(),{tag,attrs,children})
const button=new Function('E','document','localStorage','poll','ui','rpc',view.slice(0,view.indexOf('const read ='))+';function updateClients(){};return intervalButton()')(E,node(),{setItem:(k,v)=>stored=JSON.parse(v)},{active:()=>true},{showModal:(t,a)=>shown=a,hideModal:()=>hidden++},{declare:()=>{}})
button.click();shown[0].children[1].value='5';shown.at(-1).children[2].attrs.click();assert.equal(stored,undefined)
button.click();shown[0].children[1].value='3';shown.at(-1).children[4].attrs.click();assert.equal(stored.wan,3);assert.equal(hidden,2)
console.log('refresh modal cancel/save OK')
const btn2=node();doc.documentElement.lang='en';title.textContent='Session expired'
modal.querySelector=s=>s.endsWith('h4')?title:s.endsWith('.warning')?msg:btn2
new Function('baseclass','document','MutationObserver','ui','_',menu)({extend:o=>o},doc,MO,{menu:{load:async()=>({})}},s=>s).__init__()
observer()
btn2.fire('keydown',{key:'Enter'})
console.log('Non-zh, same dialog after childList mutation, Enter click count',btn2.clicked)
assert.equal(btn2.clicked,1)
