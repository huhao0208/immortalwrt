const fs=require('node:fs'),assert=require('node:assert/strict')
const read=p=>fs.readFileSync(process.argv[2]+'/files/www/luci-static/resources/'+p,'utf8')
const menu=read('yunxing-lite-menu.js')
const e=(tag,attrs={},kids=[])=>({tag,attrs,children:[kids].flat(),append(...x){this.children.push(...x)},appendChild(x){this.append(x)},insertBefore(x){this.append(x)},setAttribute(k,v){this.attrs[k]=v},querySelector:()=>e('a')})
async function run(path,search,available=true){
 const header=e('header'),body={classList:{add(){}}},loc={search,hash:'',replace(url){this.to=url}}
 const ui={menu:{load:async()=>({children:{admin:{children:{status:{children:{overview:{satisfied:true},yxhome:{satisfied:available}}}}}}})}}
 const ctx={ui,baseclass:{extend:x=>x},E:e,document:{body,querySelector:s=>s==='body > header'?header:null,createElementNS:()=>e('svg')},L:{env:{dispatchpath:['admin',...path.split('/')]},url:(...p)=>p.join('/')},location:loc}
 await new Function(...Object.keys(ctx),menu)(...Object.values(ctx)).__init__()
 return [loc.to,header.children.find(c=>c?.tag==='nav')]
}
;(async()=>{
 assert.equal((await run('status/overview',''))[0],'admin/status/yxhome')
 assert.equal((await run('status/overview','?yx=native'))[0],undefined)
 assert.deepEqual(await run('status/overview','',false),[undefined,undefined])
 for(const [i,page] of ['home','devices','apps','settings'].entries()){
 const [to,nav]=await run('status/yxhome','?yx='+page)
 assert.equal(to,undefined);assert.equal(nav.children.length,4);assert.equal(nav.children[i].attrs['aria-current'],'page')
 }
 console.log('7 navigation scenarios passed')
})()
