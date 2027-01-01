const fs=require('node:fs'),assert=require('node:assert/strict')
const text=fs.readFileSync(process.argv[2],'utf8')
const parse=new Function("raw",text.slice(text.indexOf("const match=typeof raw?.tempinfo"),text.indexOf("const mem=sys"))+";return sensor ? temp.toFixed(1) : null")
for (const bad of [null,undefined,{}, {tempinfo:null}, {tempinfo:''},{tempinfo:'n/a'},{tempinfo:'<tag>69.2°C'},{tempinfo:'151°C'},{tempinfo:'-41°C'}]) assert.equal(parse(bad),null)
assert.equal(parse({tempinfo:' 69.2°C\n'}),'69.2')
assert.equal(parse(null),null)
assert.equal(parse({tempinfo:'70 °C'}),'70.0')
assert(!text.includes('/sys/class/thermal/thermal_zone0/temp'))
console.log('Temperature format, absence, bounds, retry OK')
// Exercise the complete performance renderer with the two observed LuCI response formats.
const make=(tag,props,children)=>({tag,props,children})
const ctx={E:make,text:String,section:'home',net:{childElementCount:1},document:{hidden:false},L:{resolveDefault:(p,f)=>p.catch(()=>f)},info:async()=>({memory:{total:100,available:70},root:{total:1000,used:50},uptime:400}),cpu:async()=>({cpuusage:9}),meter:(label,number)=>[label,number],entry:()=>null}
let panel
const samples=['69.8°C',null,'69.7°C']
ctx.temperature=async()=>{const t=samples.shift();if(!t)throw new Error('Unavailable');return {tempinfo:t}}
ctx.perf={replaceChildren(...nodes){panel=nodes}}
const run=new Function(...Object.keys(ctx),text.match(/^const row = .*$/m)[0]+'\nlet perfBusy=false,lastPerf=0,refreshPerformance;'+text.slice(text.indexOf('refreshPerformance=async()=>{'),text.indexOf('async function refresh(warm='))+'return async()=>{lastPerf=0;await refreshPerformance()}')(...Object.values(ctx))
;(async()=>{
 for(const expected of ['69.8 °C',null,'69.7 °C']){
  await run()
  const lines=panel.filter(x=>x.props?.class==='yx-row' && x.children[0].children==='芯片温度')
  assert.equal(lines.length,expected?1:0)
  if(expected)assert.equal(lines[0].children[1].children,expected)
  assert.equal(panel.filter(Array.isArray).length,3)
 }
 console.log('Performance card showed temperature, hid it on failure and recovered on the next tick')
})()
