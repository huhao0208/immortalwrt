'use strict';
'require view';
'require ui';
'require poll';
'require rpc';
'require fs';
'require session';

let section, refreshHome, refreshPerformance;
const wanStats=rpc.declare({object:'network.device',method:'status',params:['name']});
const refreshOptions={
	wan:['网速与曲线',[1,2,3,5,10]],
	perf:['路由器性能',[5,10,15,30,60]],
	clients:['设备列表',[10,15,30,60]]
};
const defaultIntervals={wan:1,perf:15,clients:15};
const intervals={...defaultIntervals};
const preferenceKey='yunxing:refresh:1';
try {
	const saved=JSON.parse(localStorage.getItem(preferenceKey));
	for (const [id,[,choices]] of Object.entries(refreshOptions))
		if (choices.includes(saved?.[id])) intervals[id]=saved[id];
} catch { Object.assign(intervals,defaultIntervals); }

function intervalButton() {
	const button=E('button',{type:'button',class:'unstyled yx-interval','aria-haspopup':'dialog'});
	const label=()=>{button.textContent=poll.active()?'每 '+intervals.wan+' 秒更新 · 刷新设置':'已暂停 · 刷新设置';};
	button.setAttribute('aria-label','调整自动刷新速度');
	document.addEventListener('poll-start',label);
	// LuCI emits poll-stop before clearing its timer.
	document.addEventListener('poll-stop',()=>queueMicrotask(label));
	label();
	button.addEventListener('click',()=>{
		const fields={};
		const rows=Object.entries(refreshOptions).map(([id,[name,choices]])=>{
			const select=E('select',{'aria-label':name},choices.map(v=>E('option',{value:String(v)},v+' 秒')));
			select.value=String(intervals[id]);
			fields[id]=select;
			return E('label',{class:'yx-frequency'},[E('span',{},name),select]);
		});
		const save=()=>{
			for (const id of Object.keys(fields)) intervals[id]=Number(fields[id].value);
			ui.hideModal();
			try { localStorage.setItem(preferenceKey,JSON.stringify(intervals)); }
			catch { ui.addNotification(null,E('p',{},'浏览器未允许保存，本次设置仅在当前页面生效。')); }
			label();
			for (const [fn,id] of [[refreshHome,'wan'],[refreshPerformance,'perf'],[updateClients,'clients']]) {
				if (section!=='home') break;
				poll.remove(fn);
				poll.add(fn,intervals[id]);
			}
		};
		ui.showModal('首页刷新设置',[
			...rows,E('p',{},'仅保存在当前浏览器。设备平均速率需约 30 秒或更久才能算出。'),
			E('div',{class:'right'},[E('button',{class:'btn',click:()=>{
				if (poll.active()) poll.stop(); else poll.start();
				ui.hideModal();
			}},poll.active()?'暂停刷新':'恢复刷新'),' ',E('button',{class:'btn',click:()=>ui.hideModal()},'取消'),' ',
				E('button',{class:'btn cbi-button-positive',click:save},'保存')])
		]);
	});
	return button;
}
const read = (object,method) => rpc.declare({ object, method });
const leases = read('luci-rpc','getDHCPLeases');
const devices = read('luci-rpc','getNetworkDevices');
const interfaces = read('network.interface','dump');
const info = read('system','info');
const cpu = read('luci','getCPUUsage');
const temperature = read('luci','getTempInfo');
const text = value => document.createTextNode(String(value ?? '—'));
const card = title => E('section',{class:'yx-card'},E('h3',{},text(title)));
const row = (name,value) => E('div',{class:'yx-row'},[E('span',{},text(name)),E('b',{},text(value))]);
const native = () => E('a',{href:L.url('admin','status','overview')+'?yx=native'},'完整状态 ›');

// Only authenticated menu entries may open a panel. The address bar never supplies the URL.
function directory(tree,section,links) {
	links.clear();
	const apps = section === 'apps';
	const grid = E('div',{class:'yx-grid'});
	const search = E('input',{type:'search',placeholder:'搜索功能','aria-label':'搜索功能'});
	const groups = new Map();
	const aliases = { yxstorage:'USB 存储 挂载 硬盘 SMB 共享', yxtraffic:'深度分析 流量 采样 DPI', ksmbd:'SMB 共享', srpolicy:'设备 暂停 定时 QoS 限速 优先级', omcproxy:'多播 IPTV IGMP', syncdial:'多拨', network:'上网 宽带 拨号 LAN WAN IPv6 VLAN 局域网',
		'package-manager':'安装 软件包 更新 LXC 容器', 'zte-fwslot':'切换 槽位 原厂', nlbw:'流量 统计', zerotier:'VPN 远程' };
	const labels = {
		network:'上网方式与接口',diagnostics:'网络检测',dhcp:'地址分配 · DHCP',dns:'域名解析 · DNS',
		system:'基本设置',fwupdate:'固件更新',mounts:'存储与挂载',leds:'指示灯',logout:'退出登录',
		routes:'路由配置',omcproxy:'电视组播',syncdial:'多线多拨',flash:'备份与恢复',
		'zte-fwslot':'系统切换','package-manager':'软件商店与更新',admin:'密码与安全',
		nlbw:'基础流量统计', flowproxy:'代理分流',ksmbd:'共享目录',reboot:'重启设备'
	};
	const shortcuts = [];
	const mainGroups = [
		['网络与连接',['network/network','network/dhcp','network/dns','services/omcproxy','network/diagnostics']],
		['系统与安全',['system/system','system/admin','system/flash','system/fwupdate','system/zte-fwslot']],
		['高级网络',['network/routes','network/firewall','network/mwan3','network/syncdial','network/zte-mesh']],
		['维护工具',['system/mounts','system/leds','system/startup','system/autoreboot','system/crontab','system/ttyd','system/reboot']],
		['状态与日志',['status/overview','status/logs','status/routesj','status/nftables','status/processes','status/realtime','status/wireguard','status/mwan3']]
	];
	const hints={network:'宽带、LAN、IPv6',dhcp:'自动分配 IP',dns:'域名解析',omcproxy:'IPTV',diagnostics:'排查连接问题',
		system:'时间、语言、主题',admin:'登录密码、SSH',flash:'配置备份与恢复',fwupdate:'检查版本', 'zte-fwslot':'双系统'};
	const labelsById={network:'上网方式与接口',dhcp:'地址分配',dns:'DNS',omcproxy:'电视组播',diagnostics:'网络检测',system:'基本设置',admin:'管理权限',flash:'备份与恢复',fwupdate:'固件更新','zte-fwslot':'系统切换'};
	let logout=null;
	for (const group of ui.menu.getChildren(tree.children.admin)) {
		const children = ui.menu.getChildren(group);
		for (const item of children.length ? children : [group]) {
			const id = item.name, parent = group.name;
			const store = parent === 'system' && id === 'package-manager';
			const shortcut = store || (parent==='services' && id==='yxtraffic') ||
				(parent==='system' && id==='yxstorage') || (parent==='network' && id==='srpolicy');
			const app = ['services','vpn','nas','docker','control'].includes(parent) || shortcut;
			if (apps && !app) continue;
			const route=parent+'/'+id;
			const groupInfo=mainGroups.find(([,ids])=>ids.includes(route));
			const common=groupInfo && mainGroups.indexOf(groupInfo)<2;
			const name = (!apps && common && labelsById[id]) || (parent !== 'status' && labels[id]) || _(item.title);
			const link = parent === 'status' && id === 'overview' ? native()
				: E('a',{href:children.length ? L.url('admin',parent,id) : L.url('admin',parent)},text(name));
			if (parent==='logout') {logout=link;continue;}
			if (parent==='status' && id==='yxhome') continue;
			link.dataset.panel=route;
			links.set(route,link);
			if (!apps && common) {
				link.classList.add('yx-option');
				link.appendChild(E('small',{},text(hints[id])));
			}
			if (apps && !shortcut) {
				const icon = E('span',{class:'yx-icon','aria-hidden':'true'});
				const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
				svg.setAttribute('viewBox','0 0 24 24');
				const path=document.createElementNS(svg.namespaceURI,'path');
				const icons={
					ddns:'M2 12h20M12 2c6 5 6 15 0 20-6-5-6-15 0-20M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
					lxc:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10',
					nlbw:'M3 19V5M3 19h18M6 14l4-5 4 3 6-7',
					wol:'M12 2v10M7 5a9 9 0 1 0 10 0',
					flowproxy:'M3 6h6q4 0 4 6t5 6h3m-3-3 3 3-3 3M3 18h5l3-3m4-6 3-3h3m-3-3 3 3-3 3',
					ksmbd:'M2 6h8l2 3h10v11H2zM2 10h20',
					omcproxy:'M2 7h20v13H2zM8 3l4 4 4-4M8 22h8',
					rtp2httpd:'M4 4h16v16H4zM10 8l6 4-6 4z',
					zerotier:'M12 2l9 4v6q-1 7-9 10-8-3-9-10V6zM8 12l3 3 5-6',
					upnp:'M3 18h18v4H3zM12 18v-6M7 9q5-5 10 0M3 6q9-9 18 0'
				};
				path.setAttribute('d',icons[id]||'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z');
				svg.appendChild(path);icon.appendChild(svg);link.prepend(icon);
			}
			if (apps && shortcut) { shortcuts.push({link,query:[name,aliases[id],id].join(' ').toLowerCase()}); continue; }
			const key=apps?'已安装的应用':groupInfo?.[0] || (app?'应用与服务':'其他设置');
			if (!groups.has(key)) groups.set(key,[]);
			groups.get(key).push({link,order:groupInfo?.[1].indexOf(route)??99,query:[name,hints[id],aliases[id],_(item.title),id,parent,_(group.title),key].join(' ').toLowerCase()});
		}
	}
	if (!apps && (links.has('network/zte-mesh') || links.has('network/network'))) {
		if (!groups.has('高级网络')) groups.set('高级网络',[]);
		const route='network/xiaomi', link=E('a',{href:L.url('admin','status','yxhome')+'?yx=settings&detail=network%2Fxiaomi'},'小米组网');
		link.dataset.panel=route;
		links.set(route,link);
		groups.get('高级网络').push({link,order:5,query:'小米组网 小米路由 wifi wi-fi 无线 网络 mi mesh'});
	}
	const empty = E('p',{},'没有匹配的功能');
	const heading=E('div',{class:'yx-title'},[E('h2',{},apps?'应用中心':'设置'),...(logout?[logout]:[])]);
	function filter() {
		const q = search.value.trim().toLowerCase();
		grid.replaceChildren();
		for (const key of ['已安装的应用',...mainGroups.map(([title])=>title),'其他设置','应用与服务']) {
			const matches = (groups.get(key)||[]).filter(x=>x.query.includes(q));
			if (!matches.length) continue;
			if (!q && key==='应用与服务') continue;
			const direct=apps||key==='网络与连接'||key==='系统与安全';
			const block=direct?card(key):E('details',{class:'yx-card'},E('summary',{},text(key)));
			if (!apps) matches.sort((a,b)=>a.order-b.order);
			if (q) block.open = true;
			for (const match of matches) block.appendChild(match.link);
			grid.appendChild(block);
		}
		for (const item of shortcuts) item.link.hidden = !item.query.includes(q);
		empty.hidden = grid.childElementCount > 0 || shortcuts.some(item=>!item.link.hidden);
	}
	search.addEventListener('input',filter);
	filter();
	return E('div',{class:apps?'yx yx-apps':'yx yx-settings'},[heading,...(apps ? [E('div',{class:'yx-shortcuts'},shortcuts.map(item=>item.link))] : []),search,grid,empty]);
}

// Only use the existing read-only LuCI statistics action when its menu is available.
// Missing samples, counter resets and long pauses must not appear as zero traffic.
// On this router nlbwmon batches counters every 30 s. Compare across a full interval.
const samples=[];
const clientRates=new Map();
let sampling=false;
function rate(value) {
	if (value==null) return '—';
	if (value===0) return '0';
	if (value>=1) return value.toFixed(2)+' Mbps';
	return (value<0.0001?'<0.1':(value*1000).toFixed(1))+' Kbps';
}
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
	while (samples.length && (now-samples[0].time>65000 || now<samples[0].time)) samples.shift();
	const lastCounters=samples.findLast(s=>now-s.time>=29500);
	sampling=counters.size>0 && !lastCounters;
	const elapsed = now - lastCounters?.time;
	clientRates.clear();
	for (const [key,after] of counters) {
		const before=lastCounters?.values.get(key);
		if (before && elapsed>0 && after.every((n,i)=>n>=before[i]))
			clientRates.set(key,after.map((n,i)=>(n-before[i])*0.008/elapsed));
	}
	for (const device of list) device.rates=clientRates.get(device.macaddr?.toLowerCase());
	if (counters.size && (!samples.length || now-samples.at(-1).time>=4000))
		samples.push({time:now,values:counters});
	// Sort once, after merging access-only devices.
	return list;
}

// Both device views use the same counter interval and in-flight request.
const drawClients = new Map();
let clientList, loading=false, updated=0;
async function updateClients() {
	if (document.hidden || !drawClients.has(section) || loading || Date.now()-updated<4500) return;
	loading=true;
	try {
		clientList=await readClients();
		updated=Date.now();
		drawClients.get(section)?.();
	} finally { loading=false; }
}

// Home and Devices share a single optional AP snapshot. Never block the DHCP/rate path.
const accessNames={wifi24:'小米 AP · 2.4 GHz',wifi5:'小米 AP · 5 GHz',wifi6:'小米 AP · 6 GHz',
	bond:'小米 · 有线聚合',wired:'小米 · 有线',lan1:'云星 LAN 1',lan2:'云星 LAN 2',lan3:'云星 LAN 3',lan4:'云星 LAN 4',unknown:'未知'};
const networkNames={main:'主 Wi-Fi',iot:'物联网 Wi-Fi',ethernet:'全部有线'};
const presenceNames={online:'在线',recent:'近期活跃',offline:'疑似离线',pending:'待确认'};
let unreachable=new Set();
function networkOf(link) {
 if (!link || link.kind==='unknown') return '';
 if (!link.kind.startsWith('wifi')) return 'ethernet';
 return ['main','iot'].includes(link.network)?link.network:'';
}
function presence(link,ip) {
 if (link?.kind.startsWith('wifi') || link?.reachable===true) return 'online';
 if (networkOf(link)==='ethernet') return 'recent';
 return unreachable.has(ip)?'offline':'pending';
}
function pathName(link,short) {
 const net=networkOf(link);
 if (net==='main' || net==='iot') {
  const prefix=short?(net==='main'?'主网':'物联网'):'小米 '+networkNames[net];
  return prefix+' · '+accessNames[link.kind].split(' · ')[1];
 }
 const title=accessNames[link?.kind || 'unknown'];
 return short?title.replace(' AP · ',' · '):title;
}
let access=new Map(), accessNode, closeNode, accessUntil=0, retryAfter=0, accessBusy=false, accessMessage='', accessTimer;
function currentAccess() {
	const left=accessUntil-Date.now();
	return left>0 && left<=60000;
}
function scheduleAccess() {
	clearTimeout(accessTimer);
	if (!drawClients.has(section) || document.hidden) return;
	// Expire old labels even while LuCI polling is paused.
	if (!currentAccess() && !poll.active()) return;
	const left=(currentAccess()?accessUntil:retryAfter)-Date.now();
	accessTimer=setTimeout(updateAccess,Math.max(0,Math.min(left,120000)));
}
async function updateAccess() {
	if (!drawClients.has(section) || document.hidden || accessBusy) return;
	const redraw=()=>{ if (clientList && !document.hidden) drawClients.get(section)?.(); };
	if (!currentAccess() && (accessNode || access.size || !poll.active())) redraw();
	if (currentAccess() || !poll.active() || Date.now()<retryAfter) return scheduleAccess();
	accessBusy=true;
	let retrySeconds=120;
	try {
		const data=await fs.exec_direct('/usr/libexec/yx-access',[],'json');
		if (data?.state==='unavailable' && Number.isInteger(data.retryIn) && data.retryIn>0 && data.retryIn<=120)
			retrySeconds=data.retryIn;
		if (data?.state!=='ok' || !Array.isArray(data.clients) || !Number.isInteger(data.age) || data.age<0 || data.age>=60)
			throw new Error('missing snapshot');
		const fresh=new Map();
		for (const d of data.clients) {
			if (!/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(d?.macaddr) || !Object.hasOwn(accessNames,d.kind)) continue;
			const mac=d.macaddr.toLowerCase();
			fresh.set(mac,fresh.has(mac)?{macaddr:mac,kind:'unknown'}:d);
		}
		// The paired node itself is reachable via this verified snapshot, not its own downstream.
		const ap=data.node?.managementMAC, port=data.node?.uplink;
		if (typeof ap==='string' && /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(ap) && privateIPv4(data.node.managementIPv4))
			fresh.set(ap,{macaddr:ap,ipaddr:data.node.managementIPv4,kind:/^lan[1-4]$/.test(port)?port:'unknown',reachable:true});
		access=fresh;
		unreachable=new Set(Array.isArray(data.unreachable)?data.unreachable.filter(privateIPv4):[]);
		accessNode=data.node && typeof data.node==='object' && !Array.isArray(data.node)?data.node:null;
		accessUntil=Date.now()+(60-data.age)*1000;
		accessMessage='';
		retryAfter=0;
	} catch (e) {
		accessUntil=0;
		accessMessage=e.name==='PermissionError'?'当前登录无权读取接入方式。请先保存修改，再到设置退出并重新登录。':
			e.name==='NotFoundError'?'未安装接入识别':'接入信息暂不可用，稍后自动重试';
		retryAfter=Date.now()+retrySeconds*1000;
	} finally {
		accessBusy=false;
		redraw();
		scheduleAccess();
	}
}
function deviceRows(list,valid) {
	const rows=new Map();
	for (const d of list) {
		const mac=d.macaddr?.toLowerCase();
		const key=mac || d;
		if (!rows.has(key)) rows.set(key,{...d,link:valid?access.get(mac):null});
	}
	// Keep non-DHCP rows on a failed refresh, without displaying stale signal or port.
	for (const [mac,d] of access) {
		if (!rows.has(mac)) rows.set(mac,{macaddr:mac,ipaddr:d.ipaddr,rates:clientRates.get(mac),link:valid?d:null});
	}
	const total=d=>d.rates?d.rates[0]+d.rates[1]:-1;
	return [...rows.values()].sort((a,b)=>total(b)-total(a));
}

// Never treat an address from the snapshot as a URL or accept alternate IP spellings.
function privateIPv4(value) {
	if (typeof value!=='string' || value.length>15) return false;
	const parts=value.split('.').map(Number);
	if (parts.length!==4 || parts.join('.')!==value || !parts.every(n=>Number.isInteger(n) && n>=0 && n<=255)) return false;
	const [a,b]=parts;
	return a===10 || a===172 && b>=16 && b<=31 || a===192 && b===168;
}

// Keep the node controls mounted while DHCP rows and access snapshots refresh.
function nodeView(select,draw) {
	const model=E('strong'), count=E('small'), wire=E('span',{class:'yx-wire'});
	const toggle=E('span',{class:'yx-node-toggle'},'Wi-Fi 管理');
	const summary=E('button',{type:'button',class:'unstyled yx-topology','aria-expanded':'false','aria-controls':'yx-node-details'},[
		E('span',{class:'yx-hub'},[E('strong',{},'云星 Max'),E('small',{},'主路由')]),wire,
		E('span',{class:'yx-ap'},[model,count]),toggle
	]);
	const meta=E('div',{class:'yx-node-meta'});
	const link=E('a',{target:'_blank',rel:'noopener noreferrer'},'小米原厂设置 ↗');
	const settings=E('div',{class:'yx-node-settings'},[link,E('small',{},'需登录小米路由器')]);
	const manage=E('a',{class:'yx-mi-entry',href:L.url('admin','status','yxhome')+'?yx=settings&detail=network%2Fxiaomi&from=devices'},'小米组网 · 配置 Wi-Fi ›');
	for (const event of ['click','auxclick']) link.addEventListener(event,e=>{
		if (!currentAccess() || details.hidden || section!=='devices') e.preventDefault();
	});
	const chips=E('div',{class:'yx-node-bands','aria-label':'筛选小米接入设备'});
	const groups={wifi24:'2.4 GHz',wifi5:'5 GHz',wifi6:'6 GHz',bond:'有线聚合',wired:'有线'};
	const filters={};
	for (const kind of Object.keys(groups)) {
		const button=filters[kind]=E('button',{type:'button',class:'unstyled'});
		button.addEventListener('click',()=>{
			if (!currentAccess() || button.disabled) return;
			select.value=select.value===kind?'':kind;
			draw();
		});
		chips.appendChild(button);
	}
	const reread=E('button',{type:'button',class:'unstyled yx-light-read'},'刷新灯状态');
	const feedback=E('div',{class:'yx-light-note',role:'status'});
	const lights=E('div',{class:'yx-lights'});
	const switches={};
	const lightNames={status:'状态灯',ports:'网口灯'};
	for (const [key,name] of Object.entries(lightNames)) {
		const button=switches[key]=E('button',{type:'button',class:'unstyled',role:'switch','aria-label':name});
		button.addEventListener('click',()=>{
			if (values) return requestLights(key+(values[key]?'-off':'-on'));
		});
		lights.appendChild(E('div',{},[E('span',{},name),button]));
	}
	const details=E('div',{id:'yx-node-details'},[
		E('div',{class:'yx-node-info'},[E('strong',{},'Wi-Fi 与接入设备'),chips,manage,settings]),
		E('div',{class:'yx-light-panel'},[
			E('div',{class:'yx-light-head'},[E('strong',{},'指示灯'),reread]),
			lights,feedback,E('small',{},'网口灯开启后仅在有链路活动时亮起。'),meta
		])
	]);
	const root=E('div',{class:'yx-node'},[summary,details]);
	root.hidden=details.hidden=lights.hidden=true;
	let generation=0, pending=null, values=null;
	const errors={
		busy:'节点正在处理其他操作，请稍后刷新灯状态。',
		schedule:'小米已启用灯光定时，请在小米后台查看。',
		conflict:'小米设置已变化，请刷新灯状态后再试。',
		unavailable:'暂时无法读取指示灯，请稍后刷新灯状态。',
		unconfirmed:'未能确认操作结果，请刷新灯状态。'
	};
	function enableControls() {
		const busy=!!pending || !currentAccess();
		reread.disabled=busy;
		for (const button of Object.values(switches)) button.setAttribute('aria-disabled',String(busy || !values));
	}
	async function requestLights(action) {
		if (pending || section!=='devices' || details.hidden || document.hidden || !currentAccess()) return;
		const epoch=generation;
		const reading=action==='get';
		feedback.textContent=reading?'正在读取灯状态…':'正在更新灯状态…';
		let reply;
		try {
			pending=fs.exec_direct('/usr/libexec/yx-lights',[action],'json');
			enableControls();
			reply=await pending;
		} catch (e) {
			reply={state:e.name==='PermissionError'?'denied':reading?'unavailable':'unconfirmed'};
		} finally {
			pending=null;
		}
		if (epoch!==generation || section!=='devices' || details.hidden) return;
		const confirmed=currentAccess() && reply?.state==='ok' && [0,1].includes(reply.status) && [0,1].includes(reply.ports) &&
			(reading || action.endsWith('-on')===(reply[action.split('-')[0]]===1));
		values=confirmed?reply:null;
		lights.hidden=!values;
		if (values) {
			for (const [key,button] of Object.entries(switches)) {
				button.setAttribute('aria-checked',String(values[key]===1));
				button.textContent=values[key]?'已开启':'已关闭';
			}
			feedback.textContent='';
		} else {
			feedback.textContent=reply?.state==='denied'?'当前登录无权控制指示灯。请先保存修改，再到设置退出并重新登录。':
				Object.hasOwn(errors,reply?.state)?errors[reply.state]:errors.unconfirmed;
		}
		enableControls();
	}
	reread.addEventListener('click',()=>requestLights('get'));
	closeNode=()=>{
		generation++;
		details.hidden=lights.hidden=true;
		values=null;
		feedback.textContent='';
		summary.setAttribute('aria-expanded','false');
		toggle.textContent='Wi-Fi 管理';
	};
	summary.addEventListener('click',async()=>{
		if (!details.hidden) return closeNode();
		if (!currentAccess()) return;
		details.hidden=false;
		summary.setAttribute('aria-expanded','true');
		toggle.textContent='收起';
		const epoch=++generation;
		// A previous write can finish after a close. Always re-read; never replay a write.
		if (pending) {
			feedback.textContent='等待上一次操作完成…';
			// requestLights reports failures. Wait for settlement before the new read.
			await Promise.allSettled([pending]);
		}
		if (epoch===generation) return requestLights('get');
	});
	function render(valid,refreshing,counts) {
		const ip=valid && accessNode?.managementIPv4;
		settings.hidden=!privateIPv4(ip);
		if (!settings.hidden) link.setAttribute('href','http://'+ip+'/');
		else if (link.href) link.removeAttribute('href');
		if (!accessNode || !(valid || refreshing)) {
			if (!details.hidden) closeNode();
			root.hidden=true;
			return;
		}
		enableControls();
		chips.hidden=!valid;
		if (!valid) {
			wire.textContent='上联待确认';
			count.textContent='正在更新…';
			meta.textContent='正在更新接入信息…';
			return;
		}
		root.hidden=false;
		const {model:hardware,version,uptimeSec:sec,bands,uplink,radios}=accessNode;
		model.textContent=hardware==='RD08'?'小米 BE6500 Pro':'小米 AP';
		wire.textContent=typeof uplink==='string' && /^lan[1-4]$/.test(uplink)?'有线 · LAN '+uplink.slice(-1):'上联待确认';
		let attached=0;
		for (const [kind,title] of Object.entries(groups)) {
			const n=counts.get(kind)||0, button=filters[kind];
			attached+=n;
			const running=Array.isArray(bands) && bands.includes(kind);
			button.hidden=!n && !running;
			button.disabled=!n;
			button.setAttribute('aria-pressed',String(select.value===kind));
			if (kind==='bond' || !running) {
				button.textContent=title+' · '+n+' 台';
				continue;
			}
			const matches=Array.isArray(radios)?radios.filter(r=>r?.band===kind):[];
			const {channel,width}=matches.length===1?matches[0]:{};
			const info=[];
			if (Number.isInteger(channel) && channel>0 && channel<=(kind==='wifi24'?14:233)) info.push('信道 '+channel);
			if ([20,40,80,160,320].includes(width)) info.push('带宽 '+width+' MHz');
			const row=[E('strong',{},title),E('span',{class:'yx-radio-on'},'运行中'),E('span',{class:'yx-radio-count'},n+' 台')];
			if (info.length) row.push(E('small',{},info.join(' · ')));
			button.replaceChildren(...row);
		}
		count.textContent='接入 '+attached+' 台';
		const up=Number.isSafeInteger(sec) && sec>=0 ? (sec>=86400?Math.floor(sec/86400)+' 天 '+Math.floor(sec/3600)%24+' 小时':
			sec>=3600?Math.floor(sec/3600)+' 小时 '+Math.floor(sec/60)%60+' 分钟':sec>=60?Math.floor(sec/60)+' 分钟':'不足 1 分钟') : '';
		meta.textContent=[version?'固件 '+version:'',up?'已运行 '+up:''].filter(Boolean).join(' · ');
	}
	return {root,render};
}

function connectionCell(link,valid) {
	const kind=link?.kind || 'unknown';
	const wireless=kind.startsWith('wifi');
	const label=kind==='unknown'?(valid?'未识别':'—'):pathName(link,true);
	const icon=kind==='unknown'?'':wireless?' yx-wireless':' yx-wired';
	return E('span',{class:'yx-path'+icon,title:valid?pathName(link,false):'未获取接入信息'},text(label));
}

function clientView(full) {
	const panel = card(full?'设备列表':'连接设备');
	const results = E('div',{class:'yx-clients'}), status = E('small');
	if (!full) {
		panel.classList.add('yx-compact');
		panel.title='按平均下载和上传速率合计排序，统计可能不含加速流量';
		panel.replaceChildren(E('div',{class:'yx-title'},[E('h3',{},'连接设备'),E('a',{href:L.url('admin','status','yxhome')+'?yx=devices'},'查看全部')]));
	}
	const input = E('input',{type:'search',placeholder:'搜索名称、IP 或 MAC','aria-label':'搜索设备'});
	const select=full?E('select',{'aria-label':'按接入方式或状态筛选',disabled:true},E('option',{value:''},'全部接入方式')):null;
	const note=full?E('small',{class:'yx-access-note',role:'status'}):null;
	const node=full?nodeView(select,draw):null;
	function draw() {
		const valid=currentAccess();
		const refreshing=!valid && !accessMessage && poll.active() && (accessNode || access.size>0);
		const list = clientList && deviceRows(clientList,valid);
		results.replaceChildren();
		if (!list) {
			node?.render(false,false);
			status.textContent=full?'暂时无法读取设备信息':'—';
			if (!full) results.appendChild(E('div',{class:'yx-brief'},'暂时无法读取设备信息'));
			return;
		}
		const measured = list.some(d=>d.rates);
		const label=measured?'平均速率':sampling?'采样中，约 '+Math.max(30,intervals.clients)+' 秒':'暂无速率';
		if (!full) {
			// Count all known devices before slicing. A DHCP lease alone does not mean online.
			status.textContent=(valid?'共 ':'已知 ')+list.length+' 台';
			status.title='按设备地址合并，可能含离线设备';
			if (!list.length) {
				results.appendChild(E('div',{class:'yx-brief'},accessMessage || (valid?'暂无设备':'暂无设备记录')));
				return;
			}
			const hint=accessMessage || (!valid && !poll.active()?'接入信息已过期':'');
			if (hint) results.appendChild(E('div',{class:'yx-brief'},hint));
			results.appendChild(E('div',{class:'yx-device yx-columns'},[measured || hint?'设备名称':label,'连接方式','↓ 下载','↑ 上传'].map(v=>E('span',{},v))));
			for (const d of list.slice(0,5)) {
				const name=d.hostname || d.ipaddr || d.macaddr || '未命名设备';
				results.appendChild(E('div',{class:'yx-device'},[
					E('strong',{title:name},text(name)),connectionCell(d.link,valid),
					E('span',{},text(rate(d.rates?.[0]))),E('span',{},text(rate(d.rates?.[1])))
				]));
			}
			return;
		}
		const q = input.value.trim().toLowerCase();
		const counts=new Map();
		const names={...networkNames,...presenceNames,...accessNames};
		const groupsFor=(d,link)=>[link?.kind || 'unknown',networkOf(link),presence(link,d.ipaddr)];
		for (const d of list) {
			for (const id of groupsFor(d,d.link)) if (id) counts.set(id,(counts.get(id)||0)+1);
		}
		const previous=select.value;
		const options=Object.keys(names).filter(id=>counts.has(id));
		const key=options.map(id=>id+'='+counts.get(id)).join(',');
		if (valid && select.accessKeyCounts!==key) {
			select.replaceChildren(E('option',{value:''},'全部接入方式 · '+list.length),
				...options.map(id=>E('option',{value:id},names[id]+' · '+counts.get(id))));
			select.accessKeyCounts=key;
			select.value=counts.has(previous)?previous:'';
		}
		if (refreshing && select.accessKeyCounts) {
			// Keep the filter key without displaying an expired LAN number or client count.
			select.replaceChildren(E('option',{value:previous},'正在更新接入方式…'));
			select.value=previous;
			select.accessKeyCounts=null;
		}
		if (!valid && !refreshing) {
			select.replaceChildren(E('option',{value:''},'全部接入方式'));
			select.accessKeyCounts=null;
		}
		select.disabled=!valid;
		select.hidden=!valid && !refreshing && !!accessMessage;
		node.render(valid,refreshing,counts);
		note.textContent=valid?'':accessMessage || (!poll.active()?'接入信息已过期':'正在识别接入方式…');
		if (valid) note.textContent='无线关联或地址可达计为在线。只有转发记录时显示近期活跃，地址不可达时显示疑似离线。';
		note.hidden=false;
		const filtered = list.filter(d=>{
			// During a refresh retain the selected group, but never show expired signal or port.
			const group=refreshing?access.get(d.macaddr?.toLowerCase()):d.link;
			return (!(valid || refreshing) || !select.value || groupsFor(d,group).includes(select.value)) &&
				[d.hostname,d.ipaddr,d.macaddr].join(' ').toLowerCase().includes(q);
		});
		status.textContent=list.length+' 台设备'+(valid?' · '+(counts.get('online')||0)+' 台确认在线 · 快照有效期 60 秒':' · '+clientList.length+' 条 IPv4 租约 · 可能含离线设备')+
			(measured?'':' · '+label);
		for (const d of filtered) {
			const entry = row(d.hostname || d.ipaddr || d.macaddr || '未命名设备',d.rates ? d.rates.map((v,i)=>(i?'↑':'↓')+'\u00a0'+rate(v).replace(' ','\u00a0')).join('  ') : '—');
			entry.lastChild.setAttribute('title','平均速率 · ↓ 下载 / ↑ 上传');
			const {kind='unknown',signal}=d.link || {};
			const detail=[valid?presenceNames[presence(d.link,d.ipaddr)]:null,d.hostname?d.ipaddr:null,d.macaddr].filter(Boolean).join(' · ');
			const strength=kind.startsWith('wifi') && Number.isInteger(signal) && signal<0 && signal>=-120?'  '+signal+' dBm':'';
			entry.appendChild(E('small',{},text(detail)));
			if (valid) entry.appendChild(E('em',{class:'yx-access'+(kind==='unknown'?' yx-unknown':'')},text(pathName(d.link,false)+strength)));
			results.appendChild(entry);
		}
		if (!filtered.length) results.append(q || select?.value?'没有匹配的设备':'暂无租约');
	}
	if (full) panel.appendChild(status); else panel.firstChild.insertBefore(status,panel.firstChild.lastChild);
	if (full) {
		input.addEventListener('input',draw);
		select.addEventListener('change',draw);
		panel.appendChild(node.root);
		panel.appendChild(E('div',{class:'yx-device-tools'},[input,select]));
		panel.appendChild(note);
	}
	// Bind once, including when the first page opened is Home.
	if (!drawClients.size) {
		document.addEventListener('visibilitychange',()=>{
			if (document.hidden) return clearTimeout(accessTimer);
			if (clientList && currentAccess()) drawClients.get(section)?.();
			updateAccess();
		});
		document.addEventListener('poll-start',scheduleAccess);
	}
	panel.appendChild(results);
	drawClients.set(full?'devices':'home',draw);
	return panel;
}

const homeTargets={wan:'network/network',eth0:'network/network',lan1:'network/network',lan2:'network/network',lan3:'network/network',lan4:'network/network',processes:'status/processes'};
function shortcut(tree,target) {
	if (!Object.hasOwn(homeTargets,target)) return null;
	const [group,id]=homeTargets[target].split('/');
	if (!tree.children.admin.children[group]?.children?.[id]?.satisfied) return null;
	return L.url('admin',group,id)+(group==='network'?'?yxport='+target:'');
}
function home(tree) {
	function entry(target,name,content,style='') {
		const href=shortcut(tree,target);
		return href?E('a',{href,'data-quick':target,'aria-label':name,class:'yx-entry '+style},content):null;
	}
	const net = E('section',{class:'yx-card yx-signal'}), perf = card('路由器性能'), clients = clientView(false);
	const chart = E('canvas',{width:920,height:176,'aria-label':'最近一分钟的下载和上传速率'});
	const timeline = E('div',{class:'yx-title yx-axis'});
	let previous=null, busy=false, warming=false, perfBusy=false, lastPerf=0, lastPorts=0;
	const frequency=intervalButton();
	const ratesBox=E('div',{class:'yx-speeds'});
	const history=[];
	// Only WAN counters and aggregate rates, scoped to this browser tab.
	const key='yx:wan:1';
	let cacheWritable=true;
	try {
		const cache=JSON.parse(sessionStorage.getItem(key));
		if (cache?.sample && Date.now()-cache.sample.time<15000 && Date.now()>=cache.sample.time &&
			Array.isArray(cache.sample.bytes) && cache.sample.bytes.length===2 && cache.sample.bytes.every(Number.isSafeInteger)) {
			previous=cache.sample;
			if (Array.isArray(cache.points)) history.push(...cache.points.slice(-64).filter(v=>Number.isFinite(v?.now) && v.now<=previous.time &&
				Array.isArray(v.rates) && v.rates.length===2 && v.rates.every(n=>Number.isFinite(n)&&n>=0)));
		}
	} catch { previous=null; history.length=0; }
	function draw(rates,now) {
		if (!rates) history.length=0;
		else history.push({rates,now});
		while (history.length && history[0].now < now-60000) history.shift();
		const ctx = chart.getContext('2d');
		ctx.clearRect(0,0,920,176);
		ctx.strokeStyle='#dceae7'; ctx.lineWidth=1;
		for (const y of [36,100,164]) {ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(920,y);ctx.stroke();}
		const peak = Math.max(0.01,...history.flatMap(r=>r.rates));
		const span = history.length ? now-history[0].now : 0;
		for (const [i,color] of ['#009783','#6675d9'].entries()) {
			if (!history.length) break;
			const pts=history.map(r=>[span?918*(r.now-history[0].now)/span:918,162-r.rates[i]*146/peak]);
			ctx.strokeStyle=color;ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(...pts[0]);
			for (let k=1;k<pts.length;k++) {
				const mid=(pts[k][0]+pts[k-1][0])/2;
				ctx.bezierCurveTo(mid,pts[k-1][1],mid,pts[k][1],...pts[k]);
			}
			ctx.stroke();
			if (span) {
				ctx.lineTo(918,170);ctx.lineTo(0,170);ctx.closePath();
				const fill=ctx.createLinearGradient(0,0,0,170);
				fill.addColorStop(0,color+'30');fill.addColorStop(1,color+'02');
				ctx.fillStyle=fill;ctx.fill();
			}
			ctx.fillStyle=color;ctx.beginPath();ctx.arc(...pts[pts.length-1],5,0,2*Math.PI);ctx.fill();
		}
		timeline.replaceChildren(E('span',{},span?Math.round(span/1000)+' 秒前':'正在采样'),E('span',{},'现在'));
	}
	function meter(name,val) {
		const value=parseFloat(val);
		const fill=E('i');
		fill.style.width=Number.isFinite(value)?Math.min(100,Math.max(0,value))+'%':'0%';
		return E('div',{class:'yx-meter'},[row(name,Number.isFinite(value)?Math.round(value)+'%':'—'),E('div',{},fill)]);
	}
	function speed(label,value) {
		return E('div',{},[E('span',{},label),E('b',{},value==null?'—':value.toFixed(2)),E('small',{},'Mbps')]);
	}
	refreshPerformance=async()=>{
		if (section!=='home' || !net.childElementCount || document.hidden || perfBusy || Date.now()-lastPerf<1000) return;
		perfBusy=true;
		try {
			// Use LuCI's read-only temperature helper. Retry on the next performance tick.
			const [sys,usage,raw]=await Promise.all([info(),cpu(),temperature()].map(p=>L.resolveDefault(p,null)));
			const match=typeof raw?.tempinfo==='string' && /^(-?\d{1,3}(?:\.\d+)?)\s*°C$/.exec(raw.tempinfo.trim());
			const temp=match?Number(match[1]):NaN;
			const sensor=temp>=-40 && temp<=150;
			const mem=sys?.memory, sec=sys?.uptime, disk=sys?.root;
			const validDisk=Number.isFinite(disk?.total) && disk.total>0 && Number.isFinite(disk.used) && disk.used>=0 && disk.used<=disk.total;
			const diskLabel=validDisk?'磁盘占用 · '+(disk.used/1024).toFixed(1)+' / '+Number((disk.total/1024).toFixed(1))+' MiB':'磁盘占用';
			perf.replaceChildren(E('div',{class:'yx-title'},[E('h3',{},'路由器性能'),E('small',{class:'yx-model'},'SR1010'),entry('processes','查看进程','查看进程 ›')]),
				meter('CPU 占用',usage?.cpuusage),meter('内存占用',mem?.total && Number.isFinite(mem.available)?100*(1-mem.available/mem.total):null),
				meter(diskLabel,validDisk?100*disk.used/disk.total:null),
				...(sensor?[row('芯片温度',temp.toFixed(1)+' °C')]:[]),
				row('连续运行',Number.isFinite(sec)?Math.floor(sec/86400)+' 天 '+Math.floor(sec/3600)%24+' 小时':null));
			lastPerf=Date.now();
		} finally { perfBusy=false; }
	};
	async function refresh(warm=false) {
		if (section!=='home' || document.hidden || busy || (previous && Date.now()-previous.time<250 && net.childElementCount)) return;
		busy=true;
		try {
			// Use the narrow interface counter query between full port checks.
			let device=previous?.device, stats, dev, wan;
			if (device && Date.now()-lastPorts<5000)
				stats=(await L.resolveDefault(wanStats(device),null))?.statistics;
			if (!stats) {
				const result=await Promise.all([interfaces(),devices()].map(p=>L.resolveDefault(p,null)));
				dev=result[1];
				wan=result[0]?.interface?.find(n=>n.interface==='wan');
				device=wan?.up?wan.l3_device:null;
				stats=dev?.[device]?.stats;
				lastPorts=Date.now();
			}
			const now=Date.now();
			const sample=device && stats && [stats.rx_bytes,stats.tx_bytes].every(Number.isSafeInteger)
				? {time:now,device,bytes:[stats.rx_bytes,stats.tx_bytes]}:null;
			const valid=sample && previous && previous.device===sample.device && now>previous.time && now-previous.time<15000 &&
				sample.bytes.every((v,i)=>v>=previous.bytes[i]);
			const rates=valid?sample.bytes.map((v,i)=>(v-previous.bytes[i])*0.008/(now-previous.time)):null;
			previous=sample;
			draw(rates,now);
			try {
				if (cacheWritable) {
					if (sample) sessionStorage.setItem(key,JSON.stringify({sample,points:history}));
					else sessionStorage.removeItem(key);
				}
			} catch { cacheWritable=false; }
			ratesBox.replaceChildren(speed('下载',rates?.[0]),speed('上传',rates?.[1]));
			if (sample && history.length<2 && !warming && (!warm || rates)) {
				warming=true;
				setTimeout(()=>{ warming=false; if (net.isConnected && poll.active()) refresh(true); },320);
			}
			if (dev===undefined && stats) return;
			const portList=E('div',{class:'yx-ports'});
			let count=0,known=0;
			['eth0','lan1','lan2','lan3','lan4'].forEach((id,i)=>{
				const link=dev?.[id]?.link, on=link?.carrier ?? dev?.[id]?.carrier;
				if (on) count++;
				if (on!=null) known++;
				const rate=link?.speed;
				const label=on==null?'—':!on?'空闲':rate>=1000?rate/1000+'G':rate>0?rate+'M':'已连接';
				const name=i?'LAN '+i:'WAN';
				const parts=[E('b',{},name),E('i',{'aria-hidden':'true'},E('i')),E('span',{},label)];
				const style=on?'yx-up':'';
				portList.appendChild(entry(id,name+' 网口配置，'+label,parts,style) || E('div',{class:style},parts));
			});
			const health=E('div',{class:'yx-health'+(wan?.up?'':' yx-down')},[E('i',{},wan?.up?'✓':wan?'!':'?'),
				E('div',{},[E('h2',{},!wan?'宽带状态未知':wan.up?'宽带已连接':'宽带未连接'),frequency]),entry('wan','网络配置','网络配置 ›')]);
			net.replaceChildren(E('div',{},[health,ratesBox,chart,timeline]),E('div',{class:'yx-right'},[
				E('div',{class:'yx-title'},[E('h3',{},'网口状态'),E('small',{},known===5?'已连接 '+count+' / 5':'信息不完整')]),
				portList,E('div',{class:'yx-legend'},[E('span',{},'已连接'),E('span',{},'空闲'),E('small',{},shortcut(tree,'eth0')?'点击网口配置 ›':'端口协商速率')])]));
		} finally {
			busy=false;
			if (!lastPerf) refreshPerformance();
		}
	}
	refreshHome=()=>refresh();
	return E('div',{class:'yx yx-dashboard'},[net,E('div',{class:'yx-grid'},[perf,clients])]);
}

// A value exists only in the active display control, never in the draft or device snapshot.
function wifiViewer() {
 let active=null, timer;
 function clear() {
  clearTimeout(timer);
  if (!active) return;
  const {input,button}=active;
  active=null;
  input.value='';
  input.placeholder='••••••••';
  button.setAttribute('aria-pressed','false');
  button.setAttribute('aria-label',button.title='查看密码');
  window.removeEventListener('pagehide',clear);
  window.removeEventListener('blur',clear);
  document.removeEventListener('visibilitychange',clear);
 }
 function field(id) {
  const input=E('input',{type:'text',readonly:'readonly',autocomplete:'off',spellcheck:'false',placeholder:'••••••••','aria-label':'Wi-Fi 密码'});
  const button=E('button',{type:'button',class:'unstyled yx-eye',title:'查看密码','aria-label':'查看密码','aria-pressed':'false'});
  button.addEventListener('click',async()=>{
   const same=active?.button===button;
   clear();
   if (same || document.hidden) return;
   const op=active={input,button};
   window.addEventListener('pagehide',clear);
   window.addEventListener('blur',clear);
   document.addEventListener('visibilitychange',clear);
   button.setAttribute('aria-label',button.title='隐藏密码');
   button.setAttribute('aria-pressed','true');
   input.placeholder='正在读取…';
   timer=setTimeout(clear,9000);
   try {
    const response=await fetch(L.url('admin','yxwifi'),{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',
     body:new URLSearchParams({token:L.env.token,network:id})});
    if (!response.ok) throw new Error();
    const data=await response.json();
    if (active!==op || !input.isConnected || document.hidden) return;
    if (typeof data.value!=='string' || !data.value) throw new Error();
    input.value=data.value;
    clearTimeout(timer);
    timer=setTimeout(clear,15000);
   } catch {
    if (active!==op) return;
    clear();
    input.placeholder='无法查看，请重试';
   }
  });
  return E('div',{class:'yx-view-key'},[E('span',{},'密码'),E('div',{},[input,button])]);
 }
 return {field,clear};
}

// The AP owns the confirmation deadline. Never replay a write after a lost reply.
// Drafts live only in this panel. No form submission or browser storage.
function xiaomiPage(back,markDirty) {
 const viewer=wifiViewer();
 const content=E('div',{class:'yx-wifi-body'});
 const refresh=E('button',{type:'button',class:'unstyled'},'重新读取');
 const connect=E('button',{type:'button',class:'unstyled'},'核验并连接');
 const download=E('button',{type:'button',class:'unstyled yx-check'},'下载授权脚本');
 const invite=E('textarea',{rows:2,autocomplete:'off',spellcheck:'false',maxlength:980,placeholder:'粘贴以 YX1| 开头的整行配对信息','aria-label':'小米配对信息'});
 const verify=E('button',{type:'button',class:'unstyled yx-check'},'核验新设备');
 const feedback=E('div',{'aria-live':'polite',class:'yx-pair-result'});
 const pairing=E('details',{class:'yx-card yx-pair'},[
  E('summary',{},'配对与换机'),
  E('p',{},'已配对的小米会自动重连，重启后可能需要约 5 分钟。'),connect,
  E('h3',{},'1 · 在新小米上授权'),
  E('p',{},'仅适配 BE6500 Pro（RD08 · 1.1.123）有线中继，需要已有 SSH 管理权限。仅供本机使用，请勿转发。'),
  download,
  E('p',{},'HTTP 未加密。先通过独立可信渠道核对文件 SHA256，再将脚本传至新小米的 /tmp，在小米端运行并确认权限。'),
  E('code',{},'sh /tmp/xiaomi-rd08.sh'),
  E('h3',{},'2 · 核对新设备'),invite,verify,feedback
 ]);
 invite.addEventListener('input',()=>feedback.replaceChildren());
 async function pairRequest(op,body='') {
  const r=await fetch(L.url('admin','yxchange'),{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',
   body:new URLSearchParams({token:L.env.token,op,body})});
  if (r.status===401 || r.status===403 || r.headers?.get('content-type')?.includes('text/html')) {
   const expired=new Error();
   expired.name='PermissionError';
   throw expired;
  }
  if (!r.ok) throw new Error();
  return r;
 }
 download.addEventListener('click',async()=>{
  if (download.disabled) return;
  download.disabled=true;
  feedback.replaceChildren();
  try {
   const r=await pairRequest('installer');
   if (!r.headers.get('content-type')?.startsWith('application/octet-stream')) throw new Error();
   const file=await r.blob();
   if (!page.isConnected) return;
   if (!file.size || file.size>100000 || !(await file.slice(0,10).text()).startsWith('#!/bin/sh')) throw new Error();
   const url=URL.createObjectURL(file);
   const a=E('a',{href:url,download:'xiaomi-rd08.sh'},'手动保存脚本');
   feedback.replaceChildren(note('已请求下载（'+file.size+' 字节）。若未开始，请在 2 分钟内手动保存。'),a);
   setTimeout(()=>{
    URL.revokeObjectURL(url);
    if (a.isConnected) feedback.replaceChildren(note('保存链接已过期，可重新下载。'));
   },120000);
   a.click();
  } catch { feedback.replaceChildren(note('下载失败，请确认当前为管理员登录且脚本已安装。')); }
  finally {download.disabled=false;}
 });
 const reasons={same:'这是当前已配对设备，无需换机。',busy:'设备正在处理其他操作，请稍后重新核验。',pending:'无线配置尚未确认，请先核对两端的应用结果。',expired:'配对确认已失效，请重新核验。',address:'新设备必须接入当前管理网段。',neighbor:'地址与局域网设备不匹配，请检查上联和配对信息。',unavailable:'未通过主机身份或授权校验，请核对小米端安装结果。',incompatible:'型号、系统版本或无线模式不兼容。',invalid:'配对信息格式有误，请复制完整一行。'};
 async function enroll(ticket) {
  if (refresh.disabled || verify.disabled || !page.isConnected) return;
  if (edited) {feedback.replaceChildren(note('请先处理主 Wi-Fi 草稿，再换机。'));return;}
  const value=invite.value.trim();
  if (!/^YX1\|[0-9.]+\|[0-9a-f:]+\|[A-Za-z0-9+/=]{368,800}$/.test(value)) {
   feedback.replaceChildren(note(reasons.invalid));return;
  }
  if (ticket && !window.confirm('已核对小米本机的完整指纹？确认后云星将改为管理新设备，旧设备上的授权不会自动撤销。')) return;
  viewer.clear();
  refresh.disabled=verify.disabled=invite.disabled=download.disabled=true;
  content.inert=true;
  feedback.replaceChildren(note(ticket?'正在确认配对…':'正在核验设备身份和授权…'));
  let switched=false;
  try {
   const response=await pairRequest(ticket?'confirm':'prepare',ticket||value);
   const reply=await response.json();
   if (!page.isConnected) return;
   if (!ticket && reply.state==='checked' && reply.id && /^[a-f0-9]{64}$/.test(reply.fp)) {
    const accept=E('button',{type:'button',class:'unstyled yx-check'},'指纹一致，确认配对');
    accept.addEventListener('click',()=>enroll(reply.id));
    feedback.replaceChildren(note('3 · 请与小米本机逐字核对 SHA256 指纹，3 分钟内确认。'),E('strong',{},text(reply.addr)),E('code',{},text(reply.fp.match(/.{8}/g).join(' '))),accept);
   } else if (ticket && reply.state==='paired') {
    switched=true;
    invite.value='';
    access.clear();unreachable.clear();accessNode=null;accessUntil=retryAfter=0;
    feedback.replaceChildren(note('配对已更新。其他已打开的管理页面请刷新。'));
   } else feedback.replaceChildren(note(reasons[reply.state]||'无法确认配对状态，请重新读取。'));
  } catch {feedback.replaceChildren(note('无法确认结果，请核对管理员登录和当前连接，不要重复提交。'));}
  finally {
   refresh.disabled=verify.disabled=invite.disabled=download.disabled=false;
   content.inert=false;
   if (switched) await load();
  }
 }
 verify.addEventListener('click',()=>enroll());
 const page=E('div',{class:'yx yx-wifi'},[
  E('div',{class:'yx-panelbar'},[back,refresh]),
  E('div',{class:'yx-title'},[E('h2',{},'小米组网'),E('small',{},'有线中继')]),pairing,content
 ]);
 const obtain=async()=>{
  const data=await fs.exec_direct('/usr/libexec/yx-wifi-info',[],'json');
  if (data?.state!=='ok' || !data.wifi24 || !data.wifi5) {
   const reasons={unpaired:'本机没有配对资料。需要小米端提供直连授权。',changed:'设备身份与原配对不符。请在新路由上确认是否支持云星授权，原配对已保留。',mode:'仅支持有线中继模式。',firmware:'型号或固件版本尚未适配。',combined:'暂不支持开启 MLO 的小米路由。',busy:'小米正在响应其他请求，请稍后重试。'};
   const failure=new Error();
   failure.retryable=!data?.state || ['busy','unavailable'].includes(data.state);
   failure.hint=reasons[data?.state]||'未能验证已配对的小米。请检查有线连接、管理地址和授权。';
   throw failure;
  }
  // The collector still enforces shared backoff if the snapshot itself is unavailable.
  retryAfter=0;
  return data;
 };
 let pollTimer,transaction=null,edited=false,delay=5000,disposed=false;
 const resume=()=>{
  clearTimeout(pollTimer);
  if (!document.hidden && !refresh.disabled && !disposed) transaction?.();
 };
 function stopMonitor() {
  clearTimeout(pollTimer);transaction=null;
  document.removeEventListener?.('visibilitychange',resume);
 }
 function schedule(task,ms) {
  stopMonitor();
  if (disposed || !page.isConnected) return;
  if (ms==null) {ms=delay;delay=Math.min(60000,delay*2);}
  transaction=task;
  document.addEventListener?.('visibilitychange',resume);
  if (!document.hidden) pollTimer=setTimeout(()=>{
   if (!document.hidden && transaction===task && !refresh.disabled) task();
  },ms);
 }
 page.clearWifi=()=>{disposed=true;viewer.clear();stopMonitor();};
 const note=message=>E('p',{role:'status'},text(message));
 const transient=e=>e.name!=='PermissionError' && e.retryable!==false;
 const error=e=>e.hint || (e.name==='PermissionError'?'登录可能已过期，或账号缺少读取权限。请在新标签页登录云星，再点重新读取。':'无法读取小米配置，请检查配对和有线连接。');
 const unknown=e=>({state:e?.name==='PermissionError'?'denied':'unconfirmed'});
 const blocked={
  denied:'登录已失效或缺少管理权限。请重新登录并核对结果，不要重复提交。',
  radio_busy:'小米无线管理被占用，暂时只读。释放后会自动恢复编辑。',
  recovery_locked:'小米正在处理无线变更，暂不能确认或恢复。下方是保存值，正在自动核对。未确认时小米会尝试回退。',
  mismatch:'保存值与当前主网运行状态暂未匹配。下方仅显示保存值，正在自动复查，不会重发设置。',
  reconcile:'保存值和运行状态待核对，暂时只读。请勿再次应用。',
  unconfirmed:'正在重新连接小米，只核对状态，不会重复提交。'
 };
 const command=async(op,body={})=>{
  const response=await pairRequest(op,JSON.stringify(body));
  return response.json();
 };
 function monitor(reply,expected) {
  if (disposed || !page.isConnected) return;
  stopMonitor();
  edited=false;markDirty(false);
  pairing.hidden=true;
  if (expected && reply.id && expected!==reply.id)
   return schedule(()=>load(true,'检测到另一笔无线操作，请核对当前状态。'),800);
  if (['kept','restored'].includes(reply.state) && (!expected || reply.id!==expected))
   return schedule(()=>load(true,'连接已恢复，请核对当前配置。'),800);
  if (['ready','waiting','recovery'].includes(reply.state) && reply.id) expected=reply.id;
  const panel=card('应用结果');
  content.replaceChildren(panel);
  const messages={...blocked,kept:'已确认保留。请核对各设备的实际连接。',restored:'已恢复原配置。请检查无线连接。',conflict:'配置或事务已变化，未覆盖后续修改。',failed:'未能启动应用，请重新读取。',invalid:'参数不受支持。',unsupported:'当前无线状态与配置不一致。',unchanged:'配置没有变化。'};
  const recheck=async()=>{
   if (!page.isConnected || transaction!==recheck || document.hidden || refresh.disabled) return;
   clearTimeout(pollTimer);
   refresh.disabled=true;
   let next;
   try { next=await command('status'); } catch(e) { next=unknown(e); }
   finally { refresh.disabled=false; }
   if (transaction!==recheck) return;
   // A prior terminal record cannot prove that an unacknowledged write succeeded.
   if (reply.state==='unconfirmed' && ['kept','restored','idle'].includes(next.state))
    return load(true,'连接已恢复，请核对当前配置。');
   monitor(next,expected);
  };
  const action=(label,op)=>{
   const b=E('button',{type:'button',class:'unstyled yx-check'},label);
   b.addEventListener('click',async()=>{
    if (!panel.isConnected || !transaction || refresh.disabled) return;
    if (op==='revert' && !window.confirm('恢复可能让无线设备暂时断线，继续吗？')) return;
    stopMonitor();
    refresh.disabled=true;
    panel.replaceChildren(note('正在核对操作结果…'));
    try { monitor(await command(op,{id:reply.id}),expected); }
    catch(e) { monitor(unknown(e),expected); }
    finally { refresh.disabled=false; }
   });
   return b;
  };
  // The AP's confirmation window runs even when the browser loses the reply.
  if (['unconfirmed','busy','recovery_locked'].includes(reply.state)) delay=Math.min(delay,10000);
  if (reply.state==='recovery') {
   panel.appendChild(note('恢复尚未确认。请先核对小米无线状态。如需重试，可能会短暂断网。'));
   schedule(recheck);
   if (reply.id) panel.appendChild(action('重试恢复原配置','revert'));
  } else if (['ready','waiting','busy'].includes(reply.state)) {
   panel.appendChild(note(reply.state==='ready'?'已读回新配置。请先用设备连上目标 Wi-Fi，确认能上网后再保留。':'小米正在处理，请稍候。断线后可重新打开小米组网。'));
   if (reply.id && Number.isFinite(reply.left) && reply.left>0) {
    panel.appendChild(note('剩余约 '+reply.left+' 秒，未确认将尝试恢复原配置。'));
    if (reply.state==='ready') panel.appendChild(action('已验证连接，保留配置','keep'));
    panel.appendChild(action('恢复原配置','revert'));
   }
   schedule(recheck,reply.state==='busy'?null:5000);
  } else {
   panel.appendChild(note(messages[reply.state]||'正在核对小米状态…'));
   if (reply.state==='unconfirmed') schedule(recheck);
   else if (reply.state!=='denied') {
    const message=messages[reply.state];
    schedule(()=>load(true,blocked[reply.state]?'':message,expected,reply.state),800);
   }
  }
 }
 async function load(auto=false,notice='',expected,outcome) {
  if (disposed || (auto && edited)) return;
  if (refresh.disabled || (edited && !window.confirm('重新读取会放弃当前预览，继续吗？'))) return;
  viewer.clear();
  stopMonitor();
  refresh.disabled=true;
  edited=false;markDirty(false);
  pairing.hidden=false;
  connect.disabled=true;
  if (!auto) {delay=5000;content.replaceChildren(note('正在读取小米配置…'));}
  try {
   const state=await command('status').catch(unknown);
   if (state.state==='denied') return monitor(state);
   if (['ready','waiting','busy','recovery'].includes(state.state)) return monitor(state);
   const base=await obtain();
   if (disposed || !page.isConnected) return;
   if (['kept','restored'].includes(outcome) && (state.id!==expected || state.state!==outcome))
    notice='操作记录已变化，请核对当前配置。';
   const safe=['idle','kept','restored','failed'].includes(state.state);
   render(base,safe?null:(blocked[state.state]||'状态未识别，暂时只读。请重新核对。'),safe?notice:'');
   if (['radio_busy','recovery_locked','unconfirmed','mismatch'].includes(state.state)) {
    if (state.state==='recovery_locked') delay=Math.min(delay,10000);
    schedule(()=>load(true));
   }
   else delay=5000;
  } catch(e) {
   if (disposed || !page.isConnected) return;
   const retry=transient(e);
   content.replaceChildren(note(error(e)+(retry?' 将自动重试读取。':'')));
   if (retry) schedule(()=>load(true,notice,expected,outcome));
   else if (e.name!=='PermissionError') pairing.open=true;
  }
  finally { refresh.disabled=connect.disabled=false; }
 }
 function render(base,reason,notice) {
  const status=card('组网状态');
  if (notice) status.appendChild(note(notice));
  if (reason) status.appendChild(note(reason));
  status.append(row('主路由','云星 Max'),row('子路由器','小米 BE6500 Pro'),
   row('连接方式','有线中继 · 已连接'),note('HTTP 未加密。请只在可信局域网查看密码，15 秒后自动隐藏。'));
  const grid=E('div',{class:'yx-wifi-grid'});
  const result=E('div',{'aria-live':'polite'});
  const check=E('button',{type:'button',class:'unstyled yx-check'},'校验并预览');
  const fields=[];
  const powers={max:'穿墙',mid:'标准',min:'节能'};
  for (const [key,label] of [['wifi24','2.4 GHz'],['wifi5','5 GHz']]) {
   const data=base[key], box=card(label+' 主 Wi-Fi');
   grid.appendChild(box);
   function field(title,k,choices) {
    const control=choices?E('select',{},choices.map(([value,title])=>E('option',{value},text(title)))):
     E('input',{type:'text',autocomplete:'off',spellcheck:'false'});
    control.value=data[k];
    const display=value=>choices?choices.find(([v])=>v===value)?.[1]:value;
    fields.push({key,label,title,k,control,display});
    box.appendChild(E('label',{},[E('span',{},title),control]));
   }
   field('主网络','disabled',[['0','开启'],['1','关闭']]);
   field('Wi-Fi 名称','name');
   box.appendChild(viewer.field(key));
   const options=data.channels.map(n=>[String(n),String(n)]);
   if (data.channel==='auto'||data.channel==='0') options.unshift([data.channel,'自动']);
   else options.unshift(['0','自动']);
   field('无线信道','channel',options);
   field('信号强度','power',Object.entries(powers));
   box.append(row('配置带宽',data.width==='0'?'自动':data.width+' MHz'),
    row('独立物联网',data.iotDisabled==='0'?'已开启':'已关闭'));
  }
  if (reason) {
   for (const f of fields) f.control.disabled=true;
   content.replaceChildren(status,grid);
   return;
  }
  function changes() {
   return fields.filter(f=>f.control.value!==base[f.key][f.k]);
  }
  function invalidate() {
   viewer.clear();
   result.replaceChildren();
   edited=changes().length>0;markDirty(edited);
   if (!edited) stopMonitor();
   else if (transaction===reconnectDraft) result.appendChild(note('草稿已保留，正在自动重连。'));
  }
  grid.addEventListener('input',invalidate);
  grid.addEventListener('change',invalidate);
  // A preview failure must not replace unsaved fields or replay the preview.
  async function reconnectDraft() {
   if (disposed || !page.isConnected || refresh.disabled || !edited) return;
   stopMonitor();
   refresh.disabled=check.disabled=true;
   try {
    const fresh=await obtain();
    if (disposed || !edited) return;
    delay=5000;
    result.replaceChildren(note(JSON.stringify(fresh)===JSON.stringify(base)?
     '连接已恢复，草稿已保留。请重新校验。':'小米配置已变化，草稿已保留。请核对后重新读取。'));
   } catch(e) {
    if (!disposed && edited) draftError(e);
   } finally { refresh.disabled=check.disabled=false; }
  }
  function draftError(e) {
   const retry=transient(e) && edited;
   result.replaceChildren(note(error(e)+(retry?' 草稿已保留，正在自动重连。':'')));
   if (retry) schedule(reconnectDraft);
  }
  check.addEventListener('click',async()=>{
   if (check.disabled) return;
   stopMonitor();
   viewer.clear();
   const diff=changes();
   const items=[];
   for (const f of diff) {
    const v=f.control.value;
    if (!f.display(v) || (f.k==='name' && (!v.trim() || /[\x00-\x1f\x7f]/.test(v) || new TextEncoder().encode(v).length>32))) {
     result.replaceChildren(note(f.label+' 的'+f.title+'无效。名称需为 1–32 字节，不能包含控制字符。'));
     f.control.focus();return;
    }
    items.push(row(f.label+' · '+f.title,f.display(base[f.key][f.k])+' → '+f.display(v)));
   }
   if (!diff.length) { result.replaceChildren(note('没有修改。'));return; }
   check.disabled=refresh.disabled=true;
   for (const f of fields) f.control.disabled=true;
   result.replaceChildren(note('正在核对小米当前配置…'));
   try {
    const current=await obtain();
    if (!page.isConnected) return;
    if (JSON.stringify(current)!==JSON.stringify(base)) {
     result.replaceChildren(note('小米配置已改变，请重新读取后再编辑。'));return;
    }
    const want={wifi24:{},wifi5:{}};
    for (const f of fields) want[f.key][f.k]=f.control.value;
    if (want.wifi24.disabled==='1' && want.wifi5.disabled==='1') {
     result.replaceChildren(note('请至少保留一个主 Wi-Fi 开启。'));return;
    }
    const data={base,want};
    const decision=await command('check',data);
    if (!page.isConnected) return;
    const errors={...blocked,invalid:'请检查信道和名称。新名称仅支持中文、字母、数字、空格、点、下划线和短横线。',busy:'有待确认的操作，请重新读取。',conflict:'小米配置已变化，请重新读取。',unsupported:'当前无线状态与配置不一致，请核对小米后台。'};
    if (decision.state==='unconfirmed') { draftError(new Error());return; }
    if (decision.state!=='checked') {
     result.replaceChildren(note(errors[decision.state]||'小米未确认参数，无法应用。'));return;
    }
    result.replaceChildren(note('变更预览 · 未应用，网络未改变'),...items);
    const apply=E('button',{type:'button',class:'unstyled yx-check'},'保存并应用');
    apply.addEventListener('click',async()=>{
     if (apply.disabled || check.disabled || !apply.isConnected) return;
     viewer.clear();
     if (!window.confirm('应用将重载小米无线，手机和智能家居可能暂时断线。请在 3 分钟内重新连接并确认保留，否则小米会尝试恢复原配置。继续吗？')) return;
     apply.disabled=refresh.disabled=check.disabled=true;
     for (const f of fields) f.control.disabled=true;
     try { monitor(await command('apply',{...data,confirm:'wireless-reload'})); }
     catch(e) { monitor(unknown(e)); }
     finally { refresh.disabled=false; }
    });
    result.append(note('无线可能暂时断开。请在 3 分钟内确认保留，否则会尝试恢复原配置。'),apply);
    if (diff.some(f=>f.k==='channel' && +f.control.value>=52 && +f.control.value<=144))
     result.appendChild(note('此信道可能需要等待雷达检测。'));
   } catch(e) { draftError(e); }
   finally {
    check.disabled=refresh.disabled=false;
    for (const f of fields) f.control.disabled=false;
   }
  });
  const actions=card('保存设置');
  actions.append(note('主网络开关不控制物联网。信道与信号强度由同频段共用，实际应用可能让无线设备掉线。'),check,result);
  content.replaceChildren(status,grid,actions);
 }
 connect.addEventListener('click',async()=>{
  if (connect.disabled || refresh.disabled) return;
  await load();
 });
 refresh.addEventListener('click',()=>load());
 // Initial render attaches the panel after view.render resolves.
 setTimeout(()=>{if(page.isConnected)load()},0);
 return page;
}

return view.extend({
	async render() {
		let tree=await ui.menu.load();
		const pages=new Map();
		const directories=new Map([['apps',new Map()],['settings',new Map()]]);
		async function renewMenu() {
			// LuCI clears its stored menu after installing or removing packages.
			ui.menu.menu=null;
			tree=await ui.menu.load();
			for (const [key,links] of directories) {
				const old=pages.get(key);
				if (!old) continue;
				const page=directory(tree,key,links);
				const search=page.querySelector('input[type=search]');
				search.value=old.querySelector('input[type=search]').value;
				if (search.value) search.dispatchEvent(new Event('input'));
				pages.set(key,page);
				if (old.isConnected) old.replaceWith(page);
			}
		}
		const keyOf=url=>url.searchParams.get('yx') || 'home';
		const valid=key=>['home','devices','apps','settings'].includes(key);
		const path=new URL(L.url('admin','status','yxhome'),location.href).pathname;
		let panel=null, activeRoute='', activeTarget='', dirty=false;
		let returnTo=null;
		function detailPage(key,link) {
			const back=E('a',{class:'yx-back',href:path+'?yx='+key},key==='home'?'‹ 返回首页':key==='apps'?'‹ 返回应用':'‹ 返回设置');
			if (link.dataset?.panel==='network/xiaomi') {
				if (new URL(location.href).searchParams.get('from')==='devices') {
					back.href=path+'?yx=devices';
					back.textContent='‹ 返回设备';
				}
				return xiaomiPage(back,value=>{dirty=value;});
			}
			const full=E('a',{href:link.href,target:'_blank',rel:'noopener'},'独立打开 ↗');
			const frame=E('iframe',{class:'yx-inner',title:link.textContent,src:link.href});
			back.setAttribute('aria-label',back.textContent.slice(2));
			const wait=E('div',{class:'yx-wait',role:'status'},'正在加载…');
			frame.addEventListener('load',()=>{
				wait.remove();
				const doc=frame.contentDocument;
				if (!doc) return;
				doc.addEventListener('change',event=>{
					if (event.target.closest('.cbi-map, .cbi-modal')) dirty=true;
				});
				if (doc.querySelector('form input[type=password]') && !doc.querySelector('#view'))
					location.reload();
			});
			return E('div',{class:'yx-panel'},[E('div',{class:'yx-panelbar'},[back,full]),wait,frame]);
		}
		function canLeave() {
			const doc=panel?.querySelector('iframe')?.contentDocument;
			return !(dirty || doc?.body?.classList.contains('modal-overlay-active')) ||
				window.confirm('当前页面有未保存的编辑或正在进行的操作，确定离开吗？');
		}
		function show(key,all=false,route='',target='') {
			const href=key==='settings' && shortcut(tree,target);
			if (href) route=homeTargets[target]; else target='';
			if (section===key && activeRoute===route && activeTarget===target) return;
			if (!pages.has(key))
				pages.set(key,key==='home'?home(tree):key==='devices'?clientView(true):directory(tree,key,directories.get(key)));
			const page=pages.get(key);
			const link=href?{href,textContent:target==='processes'?'进程':target==='wan'?'网络配置':target+' 网口配置'}:directories.get(key)?.get(route);
			const previous=panel || pages.get(section);
			panel?.clearWifi?.();
			if (activeRoute==='system/package-manager' && !session.getLocalData('menu'))
				renewMenu().catch(()=>ui.addNotification(null,E('p',{},'应用菜单更新失败，请重新载入页面。')));
			panel=link?detailPage(target?'home':key,link):null;
			activeTarget=target;
			activeRoute=link?route:'';
			dirty=false;
			const next=panel || page;
			if (section==='home') {
				poll.remove(refreshHome);
				poll.remove(refreshPerformance);
			}
			if (section==='devices') closeNode();
			if (drawClients.has(section) && !drawClients.has(key)) poll.remove(updateClients);
			section=key;
			if (all) {
				next.querySelector('input[type=search]').value='';
				next.querySelector('select').value='';
			}
			if (previous!==next) previous?.replaceWith(next);
			for (const link of document.querySelectorAll('.yx-nav a')) {
				if (keyOf(new URL(link.href))===key) link.setAttribute('aria-current','page');
				else link.removeAttribute('aria-current');
			}
			if (drawClients.has(key)) {
				if (clientList!==undefined) drawClients.get(key)();
				updateClients();
				poll.add(updateClients,intervals.clients);
				if (key==='devices' && !poll.active()) poll.start();
			} else if (!poll.active()) {
				ui.hideIndicator('poll-status');
			}
			if (key==='home') {
				refreshHome();
				poll.add(refreshHome,intervals.wan);
				if (!poll.active()) poll.start();
				refreshPerformance();
				poll.add(refreshPerformance,intervals.perf);
			}
			scheduleAccess();
			return next;
		}
		// The isolated view owns its native RPC, polling, form and modal lifecycle.
		document.addEventListener('click',event=>{
			if (event.defaultPrevented || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
			if (event.target.closest('.yx-mi-entry')?.matches?.('.yx-mi-entry')) {
				event.preventDefault();
				window.history.pushState(null,'',path+'?yx=settings&detail=network%2Fxiaomi&from=devices');
				show('settings',false,'network/xiaomi');
				window.scrollTo(0,0);return;
			}
			const link=event.target.closest('.yx-nav a[href], .yx-compact a[href], header .brand[href], .yx a[data-panel], .yx a[data-quick], .yx-back');
			if (!link || link.target || link.hasAttribute('download')) return;
			if (link.dataset.panel || link.dataset.quick)
				returnTo={link,top:window.scrollY};
			const target=link.dataset.quick;
			if (target && shortcut(tree,target)) {
				event.preventDefault();
				window.history.pushState(null,'',path+'?yx=settings&quick='+target);
				show('settings',false,'',target);
				window.scrollTo(0,0);
				return;
			}
			const route=link.dataset.panel || '';
			const url=route?new URL(path+'?yx='+section,location.href):link.matches('.brand')?new URL(path,location.href):new URL(link.href);
			const key=keyOf(url);
			if (url.origin!==location.origin || url.pathname!==path || url.hash || !valid(key) ||
				[...url.searchParams.keys()].some(k=>k!=='yx')) return;
			event.preventDefault();
			if (key!==section || route!==activeRoute) {
				if (!canLeave()) return;
				if (route) url.searchParams.set('detail',route);
				window.history.pushState(null,'',url);
				show(key,key==='devices' && !!link.closest('.yx-compact'),route);
			}
			if (link.matches('.yx-back') && returnTo?.link.isConnected) {
				window.scrollTo(0,returnTo.top);
				returnTo.link.focus({preventScroll:true});
			} else window.scrollTo(0,0);
			if (!route) returnTo=null;
		});
		const current=()=>{
			const url=new URL(location.href);
			const key=keyOf(url);
			const route=url.searchParams.get('detail');
			return show(valid(key)?key:'home',false,route || '',url.searchParams.get('quick'));
		};
		window.addEventListener('popstate',()=>{
			if (canLeave()) current();
			else window.history.pushState(null,'',path+'?yx='+section+(activeTarget?'&quick='+activeTarget:'&detail='+encodeURIComponent(activeRoute)));
		});
		return current();
	},
	handleSave:null, handleSaveApply:null, handleReset:null
});
