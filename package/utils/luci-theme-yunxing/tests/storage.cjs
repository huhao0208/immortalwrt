'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = rel=>fs.readFileSync(path.join(__dirname,'..',rel),'utf8');
const resources = 'htdocs/luci-static/resources/';
const storage = new Function('baseclass',source(resources+'yunxing-storage.js'))({extend:spec=>spec});
const device = '/dev/sda1';
const mount = '/mnt/usb';
const blocks = {sda1:{dev:device,type:'ext4',mount},mmc:{dev:'/dev/mmcblk0p1'},swap:{dev:'/dev/sdb2',type:'swap'}};
const disks = storage.disks(blocks,{result:[{device,mount,size:2**30,avail:2**29}]});
assert.equal(disks.length,1);
assert.equal(disks[0].type,'ext4');
assert.equal(storage.bytes(disks[0].size),'1.0 GiB');
assert.equal(storage.bytes(disks[0].avail),'512.0 MiB');
assert.equal(storage.bytes(undefined),'—');
assert.deepEqual(storage.disks({},{result:[]}),[]);
assert.equal(storage.disks(blocks,null),null);
const globals = {'.type':'globals',interface:'lan'};
const share = {'.type':'share',path:mount+'/files',guest_ok:'no'};
const valid = {globals,share};
assert.equal(storage.unsafe(valid,disks),'');
for (const items of [null,[],storage.disks(blocks,{result:[]})])
	assert.ok(storage.unsafe(valid,items));
for (const item of [{guest_ok:'yes'},{guest_ok:undefined},{path:mount},{path:mount+'/'},
	{path:mount+'/files/..'},{path:'/etc'},{path:mount+'2/files'},{path:''}])
	assert.ok(storage.unsafe({...valid,other:{...share,...item}},disks));
for (const item of [{interface:'wan'},{interface:'lan wan'},{allow_guest_ipc:'1'}])
	assert.ok(storage.unsafe({globals:{...globals,...item},share},disks));
assert.ok(storage.unsafe({globals},disks));
const acl = JSON.parse(source('root/usr/share/rpcd/acl.d/luci-app-yunxing-traffic.json'))['luci-app-yunxing-traffic'];
assert.deepEqual(acl.write,{uci:['srdpi']});
assert.deepEqual(acl.read.file,{'/etc/init.d/srdpi':['list'],'/var/run/srdpi/status.json':['read']});
assert.deepEqual(acl.read.ubus,{file:['read','stat'],luci:['getUnixtime']});
for (const file of ['view/yunxing.js','view/yunxing/traffic.js','view/yunxing/storage.js'])
	new Function(source(resources+file));
console.log('USB disk, SMB sharing, optional traffic ACL and view syntax checks passed');
