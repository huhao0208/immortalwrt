'use strict';
'require view';
'require ui';
'require poll';
'require rpc';
'require fs';
'require srpolicy';

const section = new URLSearchParams(location.search).get('yx') || 'home';
const read = (object,method) => rpc.declare({ object, method });
const leases = read('luci-rpc','getDHCPLeases');
const devices = read('luci-rpc','getNetworkDevices');
const interfaces = read('network.interface','dump');
const info = read('system','info');
const cpu = read('luci','getCPUUsage');
const text = value => document.createTextNode(String(value ?? '—'));
const card = title => E('section',{class:'yx-card'},E('h3',{},text(title)));
const row = (name,value) => E('div',{class:'yx-row'},[E('span',{},text(name)),E('b',{},text(value))]);
const native = () => E('a',{href:L.url('admin','status','overview')+'?yx=native'},'完整状态 ›');

function directory(tree) {
	const apps = section === 'apps';
	const grid = E('div',{class:'yx-grid'});
	const search = E('input',{type:'search',placeholder:'搜索功能','aria-label':'搜索功能'});
	const groups = new Map();
	const aliases = { yxstorage:'USB 存储 挂载 硬盘 SMB 共享', yxtraffic:'深度分析 流量 采样 DPI', ksmbd:'SMB 共享', srpolicy:'设备 暂停 定时 QoS 限速 优先级', omcproxy:'多播 IPTV IGMP', syncdial:'多拨', network:'上网 宽带 拨号 LAN WAN IPv6 VLAN 局域网',
		'package-manager':'安装 软件包 更新 LXC 容器', 'zte-fwslot':'切换 槽位 原厂', nlbw:'流量 统计', zerotier:'VPN 远程' };
	const labels = {
		network:'上网设置',diagnostics:'网络检测',dhcp:'地址分配 · DHCP',dns:'域名解析 · DNS',
		routes:'路由配置',omcproxy:'电视组播',syncdial:'多线多拨',flash:'备份与恢复',
		'zte-fwslot':'系统切换','package-manager':'软件商店与更新',admin:'密码与安全',
		nlbw:'基础流量统计', flowproxy:'代理分流',ksmbd:'共享目录',reboot:'重启设备'
	};
	const shortcuts = [];
	for (const group of ui.menu.getChildren(tree.children.admin)) {
		const children = ui.menu.getChildren(group);
		for (const item of children.length ? children : [group]) {
			const id = item.name, parent = group.name;
			const store = parent === 'system' && id === 'package-manager';
			const shortcut = store || (parent==='services' && id==='yxtraffic') ||
				(parent==='system' && id==='yxstorage') || (parent==='network' && id==='srpolicy');
			const app = ['services','vpn','nas','docker','control'].includes(parent) || shortcut;
			if (apps && !app) continue;
			const name = (parent !== 'status' && labels[id]) || _(item.title);
			const link = parent === 'status' && id === 'overview' ? native()
				: E('a',{href:children.length ? L.url('admin',parent,id) : L.url('admin',parent)},text(name));
			if (apps && shortcut) { shortcuts.push({link,query:[name,aliases[id],id].join(' ').toLowerCase()}); continue; }
			const key = apps ? '已安装的应用' : parent === 'system' || parent === 'logout' ? '系统管理'
				: ['dhcp','dns','omcproxy','srpolicy'].includes(id) ? '局域网设置'
				: parent === 'network' && ['network','diagnostics'].includes(id) ? '上网设置' : '高级设置';
			if (!groups.has(key)) groups.set(key,[]);
			groups.get(key).push({link,query:[name,aliases[id],_(item.title),id,parent,_(group.title),key].join(' ').toLowerCase()});
		}
	}
	const empty = E('p',{},'没有匹配的功能');
	function filter() {
		const q = search.value.trim().toLowerCase();
		grid.replaceChildren();
		for (const key of ['已安装的应用','上网设置','局域网设置','系统管理','高级设置']) {
			const matches = (groups.get(key)||[]).filter(x=>x.query.includes(q));
			if (!matches.length) continue;
			const block = apps ? card(key) : E('details',{class:'yx-card'},E('summary',{},text(key)));
			if (q) block.open = true;
			for (const match of matches) block.appendChild(match.link);
			grid.appendChild(block);
		}
		for (const item of shortcuts) item.link.hidden = !item.query.includes(q);
		empty.hidden = grid.childElementCount > 0 || shortcuts.some(item=>!item.link.hidden);
	}
	search.addEventListener('input',filter);
	filter();
	return E('div',{class:'yx'},[E('h2',{},apps?'应用中心':'设置'),apps ? E('div',{class:'yx-shortcuts'},shortcuts.map(item=>item.link)) : null,search,grid,empty]);
}

// Only use the existing read-only LuCI statistics action when its menu is available.
// Missing samples, counter resets and long pauses must not appear as zero traffic.
let lastCounters = null;
async function readClients() {
	const tree = await ui.menu.load();
	const enabled = tree.children.admin?.children?.services?.children?.nlbw?.satisfied;
	const [data, traffic] = await Promise.all([
		L.resolveDefault(leases(),null),
		enabled ? L.resolveDefault(fs.exec_direct('/usr/libexec/nlbwmon-action',['download','-g','mac'],'json'),null) : null
	]);
	const list = data?.dhcp_leases;
	if (!Array.isArray(list)) return null;
	const now = Date.now(), counters = new Map();
	if (Array.isArray(traffic?.columns) && Array.isArray(traffic.data)) {
		const [mac,rx,tx] = ['mac','rx_bytes','tx_bytes'].map(key=>traffic.columns.indexOf(key));
		for (const r of traffic.data) {
			if (Array.isArray(r) && r[mac] && [r[rx],r[tx]].every(Number.isSafeInteger))
				counters.set(String(r[mac]).toLowerCase(),[r[rx],r[tx]]);
		}
	}
	const elapsed = now - lastCounters?.time;
	for (const device of list) {
		const key = device.macaddr?.toLowerCase();
		const before = lastCounters?.values.get(key), after = counters.get(key);
		if (before && after && elapsed>0 && elapsed<45000 && after.every((n,i)=>n>=before[i]))
			device.rates = after.map((n,i)=>(n-before[i])*0.008/elapsed);
	}
	lastCounters = {time:now,values:counters};
	return list.sort((a,b)=>(b.rates?.[0]??-1)-(a.rates?.[0]??-1));
}

function clientView(full, policy) {
	const panel = card(full?'设备列表':'连接设备');
	const results = E('div'), status = E('small');
	const input = E('input',{type:'search',placeholder:'搜索名称、IP 或 MAC','aria-label':'搜索设备'});
	let list = null;
	function draw() {
		results.replaceChildren();
		if (!list) {
			status.textContent='暂时无法读取设备信息';
			return;
		}
		const q = input.value.trim().toLowerCase();
		const filtered = list.filter(d=>[d.hostname,d.ipaddr,d.macaddr].join(' ').toLowerCase().includes(q));
		const measured = list.some(d=>d.rates);
		status.textContent=list.length+' 条 IPv4 租约 · 可能含离线设备'+(measured?' · ↓ / ↑ Mbps':'');
		for (const d of filtered.slice(0,full?filtered.length:4)) {
			const entry = row(d.hostname || d.macaddr || '未命名设备',d.rates ? d.rates.map(v=>v.toFixed(2)).join(' / ') : measured?'—':d.ipaddr);
			if (full) entry.appendChild(E('small',{},text([measured?d.ipaddr:null,d.macaddr].filter(Boolean).join(' · '))));
			const mac = srpolicy.mac(d.macaddr);
			if (full && policy && mac) {
				entry.appendChild(E('a',{href:L.url('admin','network','srpolicy')+'?mac='+encodeURIComponent(mac)},policy.readonly?'查看规则':'上网管理'));
			}
			results.appendChild(entry);
		}
		if (!filtered.length) results.append(q?'没有匹配的设备':'暂无租约');
	}
	panel.appendChild(status);
	if (full) {
		if (policy) panel.appendChild(E('a',{href:L.url('admin','network','srpolicy')},'上网管理'));
		input.addEventListener('input',draw);
		panel.appendChild(input);
	}
	panel.appendChild(results);
	poll.add(async () => {
		if (!document.hidden) {
			list = await readClients();
			draw();
		}
	},15);
	return panel;
}

function home() {
	const net = card('宽带连接'), performanceCard = card('路由器性能'), clients = clientView(false);
	const chart = E('canvas',{width:720,height:100,'aria-label':'近期下载和上传速率'});
	let previous = null, tick = 0;
	const history = [];
	async function refresh() {
		if (document.hidden) return;
		const slow = tick++ % 3 === 0;
		const [status,dev,sys,usage] = await Promise.all([interfaces(), devices(), slow ? info() : null,
			slow ? cpu() : null].map(p=>L.resolveDefault(p,null)));
		const links = status?.interface;
		const wan = links?.find(n=>n.interface==='wan');
		const stats = dev?.[wan?.l3_device]?.stats;
		const now = Date.now();
		const sample = stats && [stats.rx_bytes,stats.tx_bytes].every(Number.isFinite)
			? { time:now, device:wan.l3_device, bytes:[stats.rx_bytes,stats.tx_bytes] } : null;
		const valid = sample && previous && previous.device===sample.device && now>previous.time && now-previous.time<15000 &&
			sample.bytes.every((v,i)=>v>=previous.bytes[i]);
		const rates = valid ? sample.bytes.map((v,i)=>(v-previous.bytes[i])*0.008/(now-previous.time)) : null;
		previous = sample;
		if (!rates) history.length=0;
		else history.push(rates);
		if (history.length>13) history.shift();
		const ctx = chart.getContext('2d');
		ctx.clearRect(0,0,720,100);
		const peak = Math.max(1,...history.flat());
		['#008673','#6174ce'].forEach((color,j)=>{
			ctx.beginPath(); ctx.strokeStyle=color; ctx.lineWidth=3;
			history.forEach((pair,i)=>ctx.lineTo(720-(history.length-1-i)*60,96-pair[j]*90/peak));
			ctx.stroke();
		});
		const ports = E('div',{class:'yx-ports'});
		const speeds = E('div',{class:'yx-speeds'},[
			row('↓ 下载',rates?rates[0].toFixed(2)+' Mbps':null),row('↑ 上传',rates?rates[1].toFixed(2)+' Mbps':null)
		]);
		['eth0','lan1','lan2','lan3','lan4'].forEach((id,i)=>{
			const carrier = dev?.[id]?.link?.carrier ?? dev?.[id]?.carrier;
			ports.appendChild(E('span',{class:carrier?'connected':''},text((i?'LAN '+i:'WAN')+' · '+(carrier==null?'—':carrier?'已连接':'空闲'))));
		});
		net.replaceChildren(E('h2',{},!wan?'宽带状态未知':wan.up?'宽带已连接':'宽带未连接'),
			speeds,chart,ports);
		const mem = sys?.memory;
		const seconds = sys?.uptime;
		if (slow) {
			performanceCard.replaceChildren(E('h3',{},'路由器性能'),row('CPU 占用',usage?.cpuusage),
				row('内存占用',mem?.total && Number.isFinite(mem.available)?Math.round(100*(1-mem.available/mem.total))+'%':null),
				row('连续运行',Number.isFinite(seconds)?Math.floor(seconds/86400)+' 天 '+Math.floor(seconds/3600)%24+' 小时':null));
		}
	}
	poll.add(refresh,5);
	return E('div',{class:'yx'},[net,E('div',{class:'yx-grid'},[performanceCard,clients])]);
}

return view.extend({
	async render() {
		if (section==='devices') {
			const policy = (await ui.menu.load()).children.admin?.children?.network?.children?.srpolicy;
			return clientView(true,policy?.satisfied ? policy : null);
		}
		if (section==='settings'||section==='apps') return directory(await ui.menu.load());
		return home();
	},
	handleSave:null, handleSaveApply:null, handleReset:null
});
