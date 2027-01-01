const assert=require('node:assert/strict'),fs=require('node:fs')
const code=fs.readFileSync(process.argv[2],'utf8')
let now=0,bytes=1000
const read=new Function("ui","fs","leases","L","Date",code.slice(code.indexOf("const samples="),code.indexOf("// Both device views"))+"; return async()=>{const [a]=await readClients();return [sampling,rate(a.rates?.[0]),rate(a.rates?.[1])]}")({menu:{load:()=>({children:{admin:{children:{services:{children:{nlbw:{satisfied:true}}}}}}})}},{exec_direct:()=>({columns:['mac','rx_bytes','tx_bytes'],data:[['aa',bytes,0]]})},()=>({dhcp_leases:[{macaddr:'AA'}]}),{resolveDefault:x=>x},{now:()=>now})
;(async()=>{
assert.deepEqual(await read(),[true,'—','—'])
now=15000;assert.deepEqual(await read(),[true,'—','—'])
now=30000;bytes+=3750;assert.deepEqual(await read(),[false,'1.0 Kbps','0'])
now=45000;bytes+=3750000;assert.deepEqual(await read(),[false,'1.00 Mbps','0'])
now=60000;bytes=0;assert.deepEqual(await read(),[false,'—','—'])
now=150000;assert.deepEqual(await read(),[true,'—','—'])
console.log('6 sampling cases passed')
})()
