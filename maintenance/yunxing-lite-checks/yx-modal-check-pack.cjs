const fs=require('fs'),assert=require('assert').strict
const menu=fs.readFileSync('maintenance/yunxing-lite/files/www/luci-static/resources/yunxing-lite-menu.js','utf8')
class Node{
 constructor(tag,attrs={},content=[]){
  this.tag=tag;this.attrs=attrs;this.childNodes=[];this.listeners={};this.open=false;this.value='';this.dataset={package:attrs['data-package']}
  this.classList=new Set((attrs.class||'').split(' '));this.classList.contains=this.classList.has
  this.append(...[content].flat())
 }
 appendChild(c){if(c.parent)c.parent.childNodes.splice(c.parent.childNodes.indexOf(c),1);this.childNodes.push(c);c.parent=this;return c}
 append(...items){for(let c of items)this.appendChild(typeof c==='string'?txt(c):c)}
 get firstElementChild(){return this.childNodes.find(i=>i.tag!=='text')||null}
 get textContent(){return this.tag==='text'?this.str:this.childNodes.map(i=>i.textContent).join('')}
 set textContent(v){this.childNodes=[];this.append(v)}
 replaceWith(n){const p=this.parent;p.childNodes.splice(p.childNodes.indexOf(this),1,n);n.parent=p;this.parent=null}
 closest(selector){if(this.tag==='details'&&(selector==='details'||(this.open&&selector.includes('[open]'))))return this;return this.parent?.closest(selector)}
 querySelector(sel){return this.childNodes.find(n=>n.tag===sel.replace(':scope > ',''))}
 addEventListener(k,f){this.listeners[k]=f}
 focus(){this.focused=true}
}
function E(...args){return new Node(...args)}
function txt(v){return Object.assign(E('text'),{str:v})}
function install(path,view){
 const doc={querySelector:()=>view,createTextNode:txt}
 let observe
 class MutationObserver{constructor(fn){observe=fn}observe(){}}
 const a=menu.indexOf("if (path==='status/processes')")
 const b=menu.indexOf('const tab = onHome',a)
 assert(a>0&&b>a)
 new Function('path','E','document','MutationObserver',menu.slice(a,b))(path,E,doc,MutationObserver)
 new Function('view',menu.slice(menu.indexOf("view.addEventListener('keydown',event=>{"),menu.indexOf('let frame=0;')))(view)
 return ()=>observe()
}
const view=E('div'),link=E('a',{},'链接'),s=E('td',{},'短'.repeat(110)),l=E('td',{},['长'.repeat(109),link])
const desc=[s,l],removes=[]
function remove(pkg){
 const button=E('button',{'data-package':pkg,class:'cbi-button-negative'},'卸载')
 const box=E('div',{},button)
 button.addEventListener('click',()=>button.touched=true);removes.push(button)
 return {button,box}
}
view.querySelectorAll=s=>({'#packages td:nth-child(4)':desc,'.cbi-button-negative[data-package]':removes})[s]
const u=remove('luci-app-example')
const refresh=install('system/package-manager',view)
assert.equal(s.firstElementChild,null)
assert.equal(l.firstElementChild.tag,'details')
assert.equal(l.firstElementChild.firstElementChild.textContent,'长'.repeat(80)+'…')
assert.equal(l.firstElementChild.childNodes[2],link)
const holder=u.box.firstElementChild
assert.equal(holder.open,false);assert.equal(holder.attrs.name,'yx-packages');assert.equal(holder.firstElementChild.attrs['aria-label'],'管理 luci-app-example')
assert.equal(holder.childNodes[1],u.button)
holder.open=true;refresh();assert.equal(holder,u.box.firstElementChild);assert.equal(holder.open,true);assert.equal(l.firstElementChild.childNodes.length,3)
for(const [box,target] of [[holder,u.button],[l.firstElementChild,link]]){
 box.open=true;view.listeners.keydown({key:'Escape',target,defaultPrevented:true});assert(box.open)
 view.listeners.keydown({key:'Escape',target});assert.equal(box.open,false);assert.equal(box.firstElementChild.focused,true)
}
assert(!u.button.touched);u.button.listeners.click();assert(u.button.touched)
const next=remove('second-package');desc.push(E('td',{},'a'.repeat(120)));refresh()
assert.equal(next.box.firstElementChild.tag,'details');assert.equal(desc[2].firstElementChild.tag,'details')
console.log('PASS package 110/111, summary length, preserve native nodes, remove collapsed, Esc + focus, no duplicate, dynamic addition')
const root=E('div'),table=E('table'),head={cells:Array.from({length:6},()=>E('th'))}
let tools,empty
root.querySelector=s=>s==='table.table'?table:null
root.querySelectorAll=s=>s==='tr.yx-process'?table.rows.filter(n=>n.classList?.contains('yx-process')):[]
table.before=(a,b)=>{tools=a;empty=b;tools.isConnected=true}
table.querySelectorAll=s=>s==='tr:not(.yx-process)'?table.rows.filter(n=>!n.classList?.contains('yx-process')):[]
function row(pid,usr,cmd){
 const r=E('tr');r.cells=[E('td',{},String(pid)),E('td',{},usr),E('td',{},E('span',{},cmd)),E('td',{},'1%'),E('td',{},'2%'),E('td',{},E('div',{},E('button',{},'终止')))]
 return r
}
table.rows=[head,row(337,'root','/bin/alpha'),row(545,'tester','/bin/beta '+ 'xyz'.repeat(15))]
const update=install('status/processes',root)
const [input,count]=tools.childNodes
function check(q,n){
 input.value=q;input.listeners.input()
 assert.equal(count.textContent,n+' / 2 个进程')
 assert.equal(empty.hidden,n>0)
}
assert.equal(count.textContent,'2 个进程')
check('337',1);assert(table.rows[2].hidden)
check(' TestER ',1);assert(table.rows[1].hidden)
check('xyz',1);assert(table.rows[1].hidden)
check('missing',0)
table.rows=[head,row(771,'root','/bin/missing'),row(772,'normal','/bin/example'),row(773,'other','/bin/missing')]
update()
assert.equal(count.textContent,'2 / 3 个进程');assert.equal(input.value,'missing');assert(empty.hidden)
assert.deepEqual(table.rows.slice(1).map(r=>r.hidden),[false,true,false])
assert.equal(table.rows[1].cells[5].firstElementChild.tag,'details')
update();assert.equal(count.textContent,'2 / 3 个进程')
input.value='';input.listeners.input();assert.equal(count.textContent,'3 个进程');assert(table.rows.slice(1).every(r=>!r.hidden))
console.log('PASS process PID, username, long command, no match, preserving search on full row replacement, clear')
if(process.argv.includes('--delta')){
 input.value='missing';input.listeners.input()
 table.rows.pop();update()
 console.log('After removal only expected 1 / 2, got',count.textContent)
 assert.equal(count.textContent,'1 / 2 个进程')
}
