'use strict';
'require view';
'require ui';
'require poll';
'require rpc';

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
	const labels = {
		network:'上网设置',diagnostics:'网络检测',dhcp:'地址分配 · DHCP',dns:'域名解析 · DNS',
		routes:'路由配置',omcproxy:'电视组播',syncdial:'多线多拨',flash:'备份与恢复',
		'zte-fwslot':'系统切换','package-manager':'软件商店与更新',admin:'密码与安全',
		flowproxy:'代理分流',nlbw:'带宽监控',reboot:'重启设备'
	};
	const shortcuts = [];
	for (const group of ui.menu.getChildren(tree.children.admin)) {
		const children = ui.menu.getChildren(group);
		for (const item of children.length ? children : [group]) {
			const id = item.name, parent = group.name;
			const store = parent === 'system' && id === 'package-manager';
			const app = parent === 'services' || parent === 'vpn' || store;
			if (apps && !app) continue;
			const name = (parent !== 'status' && labels[id]) || _(item.title);
			const link = parent === 'status' && id === 'overview' ? native()
				: E('a',{href:children.length ? L.url('admin',parent,id) : L.url('admin',parent)},text(name));
			if (apps && store) { shortcuts.push(link); continue; }
			const key = apps ? '已安装的应用' : parent === 'system' || parent === 'logout' ? '系统管理'
				: ['dhcp','dns','omcproxy'].includes(id) ? '局域网设置'
				: parent === 'network' && ['network','diagnostics'].includes(id) ? '上网设置' : '高级设置';
			if (!groups.has(key)) groups.set(key,[]);
			groups.get(key).push({link,query:[name,_(item.title),id,parent,_(group.title),key].join(' ').toLowerCase()});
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
		empty.hidden = grid.childElementCount > 0;
	}
	search.addEventListener('input',filter);
	filter();
	return E('div',{class:'yx'},[E('h2',{},apps?'应用中心':'设置'),...shortcuts,search,grid,empty]);
}

function clientView(data, full) {
	const list = data?.dhcp_leases;
	const panel = card('设备 · IPv4 租约');
	if (!Array.isArray(list)) {
		panel.append('暂时无法读取租约');
		return panel;
	}
	const results = E('div');
	const input = E('input',{type:'search',placeholder:'搜索名称、IP 或 MAC','aria-label':'搜索设备'});
	const draw = () => {
		const q = input.value.trim().toLowerCase();
		const filtered = list.filter(d=>[d.hostname,d.ipaddr,d.macaddr].join(' ').toLowerCase().includes(q));
		results.replaceChildren();
		for (const d of filtered.slice(0,full?filtered.length:4)) {
			const entry = row(d.hostname || d.macaddr || '未命名设备',d.ipaddr);
			if (full) entry.appendChild(E('small',{},text(d.macaddr)));
			results.appendChild(entry);
		}
		if (!filtered.length) results.append(q?'没有匹配的设备':'暂无租约');
	};
	panel.appendChild(E('small',{},text(list.length+' 条租约，包含可能已离线的设备')));
	if (full) {
		input.addEventListener('input',draw);
		panel.appendChild(input);
	}
	draw();
	panel.appendChild(results);
	return panel;
}

function home() {
	const net = card('宽带连接'), performanceCard = card('路由器性能'), clients = E('div');
	const chart = E('canvas',{width:720,height:100,'aria-label':'近期下载和上传速率'});
	let previous = null, tick = 0;
	const history = [];
	async function refresh() {
		if (document.hidden) return;
		const slow = tick++ % 3 === 0;
		const [status,dev,sys,usage,hosts] = await Promise.all([interfaces(), devices(), info(),
			slow ? cpu() : null, slow ? leases() : null].map(p=>L.resolveDefault(p,null)));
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
		['eth0','lan1','lan2','lan3','lan4'].forEach((id,i)=>{
			const carrier = dev?.[id]?.link?.carrier ?? dev?.[id]?.carrier;
			ports.appendChild(E('span',{class:carrier?'connected':''},text((i?'LAN '+i:'WAN')+' · '+(carrier==null?'—':carrier?'已连接':'空闲'))));
		});
		net.replaceChildren(E('h2',{},!wan?'宽带状态未知':wan.up?'宽带已连接':'宽带未连接'),
			row('↓ 下载',rates?rates[0].toFixed(2)+' Mbps':null),row('↑ 上传',rates?rates[1].toFixed(2)+' Mbps':null),chart,ports);
		const mem = sys?.memory;
		const seconds = sys?.uptime;
		if (slow) {
			performanceCard.replaceChildren(E('h3',{},'路由器性能'),row('CPU 占用',usage?.cpuusage),
				row('内存占用',mem?.total && Number.isFinite(mem.available)?Math.round(100*(1-mem.available/mem.total))+'%':null),
				row('连续运行',Number.isFinite(seconds)?Math.floor(seconds/86400)+' 天 '+Math.floor(seconds/3600)%24+' 小时':null));
			clients.replaceChildren(clientView(hosts,false));
		}
	}
	poll.add(refresh,5);
	return E('div',{class:'yx'},[net,E('div',{class:'yx-grid'},[performanceCard,clients])]);
}

return view.extend({
	async render() {
		if (section==='devices') return clientView(await L.resolveDefault(leases(),null),true);
		if (section==='settings'||section==='apps') return directory(await ui.menu.load());
		return home();
	},
	handleSave:null, handleSaveApply:null, handleReset:null
});
