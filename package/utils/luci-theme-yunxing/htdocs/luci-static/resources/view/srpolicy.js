'use strict';
'require view';
'require ui';
'require uci';
'require rpc';
'require fs';
'require srpolicy as policy';

const config = 'srpolicy';
const receiptKey = 'srpolicy.pending';
const clock = rpc.declare({object:'luci',method:'getUnixtime',expect:{result:0}});
const interfaces = rpc.declare({object:'network.interface',method:'dump',expect:{interface:[]}});
const device = rpc.declare({object:'network.device',method:'status',params:['name']});
const changes = rpc.declare({object:'uci',method:'changes',expect:{changes:{}},reject:true});
const text = v => document.createTextNode(String(v ?? '—'));
const title = {allow:'允许上网',pause:'暂停上网',schedule:'定时暂停'};
const action = (label, click, primary=false) => E('button',{
	type:'button', class:'btn'+(primary?' cbi-button-action important':''),click
},text(label));
const hint = s=>E('p',{class:'sr-hint'},text(s));
function select(items, value) {
	const el = E('select',{},items.map(([id,name])=>E('option',{value:id},text(name))));
	el.value = value;
	return el;
}
async function readStatus() {
	const [raw,now] = await Promise.all([
		L.resolveDefault(fs.read('/var/run/srpolicy/status.json'),null), L.resolveDefault(clock(),null)
	]);
	let status = null;
	try { status = JSON.parse(raw); } catch (err) { console.warn('Invalid srpolicy report',err); }
	return {status,now};
}
async function bridgePorts(lan) {
	const list = await interfaces();
	const bridge = list.find(n=>n.interface===lan)?.l3_device;
	if (!bridge) return [];
	const result = await device(bridge);
	return Array.isArray(result['bridge-members']) ? result['bridge-members'] : [];
}
function summary(rule) {
	const parts = [rule.enabled==='0'?'规则停用':title[rule.mode || 'allow'] || '未知模式'];
	if (rule.mode==='schedule') parts.push(policy.window(rule.start,rule.end)||'时间无效');
	if ((+rule.upload || +rule.download || +rule.priority) && rule.port) parts.push(rule.port.toUpperCase());
	if (+rule.upload) parts.push('上传 '+rule.upload+' Mbps');
	if (+rule.download) parts.push('下载 '+rule.download+' Mbps');
	if (+rule.priority) parts.push('优先级 '+rule.priority);
	return parts.join(' · ');
}
function model(rule) {
	return Object.assign({enabled:'1',mode:'allow',upload:'0',download:'0',priority:'0',port:''},rule);
}

return view.extend({
	handleSave:null, handleSaveApply:null, handleReset:null,

	async load() {
		return Promise.all([uci.load(config).then(()=>true,()=>false),readStatus()]);
	},

	render([loaded, initial]) {
		const main = uci.get(config,'main');
		if (!loaded || main?.['.type']!=='policy' || !L.env.nodespec?.satisfied)
			return hint('无法读取上网管理配置，请检查访问权限和服务是否已安装。');
		const writable = L.hasViewPermission() === true;
		const enabled = main.enabled==='1';
		const rules = uci.sections(config,'device');
		const requested = policy.mac(new URLSearchParams(location.search).get('mac'));
		const root = E('div',{class:'yx sr-policy'},E('h2',{},'上网管理'));
		const state = E('p',{role:'status'});
		const notice = E('p',{role:'alert'});
		const panel = E('section',{class:'yx-card'},[
			E('h3',{},enabled?'管理已开启':'管理已关闭'),
			hint(enabled?'已启用的设备规则会参与下发。':'可先配置规则。总开关关闭时不会限制设备。'),
			state,notice
		]);
		root.appendChild(panel);
		let current = initial, pending = null, busy = false;
		try { pending = JSON.parse(sessionStorage.getItem(receiptKey)); }
		catch (e) { console.warn('Cannot read pending policy receipt',e); }
		function showStatus(result) {
			current = result;
			const message = policy.report(result.status,result.now,pending,enabled);
			state.textContent = (pending?'配置已提交。':'')+message;
			if (pending && !message.startsWith('未确认')) {
				pending = null;
				sessionStorage.removeItem(receiptKey);
			}
		}
		showStatus(initial);
		if (pending) {
			let tries = 0;
			const retry = async () => {
				if (!state.isConnected || busy) return;
				showStatus(await readStatus());
				if (pending && ++tries < 5) window.setTimeout(retry,2000);
			};
			window.setTimeout(retry,1500);
		}
		const refresh = action('刷新状态',async ev=>{
			const btn = ev.currentTarget;
			btn.disabled = true;
			try { showStatus(await readStatus()); }
			finally { btn.disabled = false; }
		});
		panel.appendChild(refresh);

		// LuCI applies the entire pending UCI set. Never silently include other edits.
		async function commit(mutate, proposed, checkPort) {
			if (!writable || busy) return;
			busy = true;
			notice.textContent = '正在核对配置…';
			let staged = false;
			try {
				if (Object.keys(await changes()).length)
					throw new Error('有尚未应用的更改，请在 LuCI 顶栏先处理，再刷新此页。');
				const snapshot = await uci.callLoad(config);
				const original = [main,...rules];
				const same = original.every(r=>{
					const fresh = snapshot[r['.name']];
					return fresh && fresh['.type']===r['.type'] &&
						Object.keys({...r,...fresh}).every(k=>k.startsWith('.') || JSON.stringify(fresh[k])===JSON.stringify(r[k]));
				});
				if (!same || Object.values(snapshot).filter(r=>r['.type']==='device').length!==rules.length)
					throw new Error('配置已变化，请刷新后重试。');
				const result = await readStatus();
				const seen = new Set();
				for (const item of proposed) {
					const r = model(item), mac = policy.mac(r.mac);
					const problem = policy.validate(r,result.status);
					if (problem) throw new Error(r.mac+' · '+problem);
					if (seen.has(mac)) throw new Error('同一 MAC 只能有一条规则。');
					seen.add(mac);
				}
				const limits = checkPort.filter(r=>+r.upload || +r.download || +r.priority);
				if (limits.length) {
					const ports = await bridgePorts(main.lan);
					if (limits.some(r=>!ports.includes(r.port)))
						throw new Error('无法确认所选端口属于当前 LAN 网桥，请检查网络接口和接线。');
				}
				staged = true;
				mutate();
				await uci.save();
				const delta = Object.keys(await changes());
				if (delta.length!==1 || delta[0]!==config)
					throw new Error(delta.length?'存在其他待处理更改，未自动应用。':'没有需要应用的变化。');
				const previous = result.status?.time || 0;
				const begin = await L.resolveDefault(clock(),null);
				document.addEventListener('uci-applied',()=>{
					sessionStorage.setItem(receiptKey,JSON.stringify({begin,previous}));
				},{once:true});
				notice.textContent = '等待 LuCI 应用。若取消或失败，请先检查待应用的更改并刷新此页。';
				ui.changes.apply(true);
			} catch (err) {
				notice.textContent = (err.message || '无法保存，请检查权限或连接。')+(staged?' 请刷新并核对待应用的更改。':'');
				notice.scrollIntoView({block:'center'});
				if (!staged) busy = false;
			}
		}

		function confirm(label, explanation, run) {
			ui.showModal(label,[hint(explanation),E('div',{class:'button-row'},[
				action('取消',()=>ui.hideModal()),action('保存并应用',()=>{ui.hideModal();run();},true)
			])]);
		}
		if (writable) {
			panel.appendChild(action(enabled?'关闭管理':'开启管理',()=>{
				const active = rules.filter(r=>r.enabled!=='0');
				confirm(enabled?'关闭全部设备管理？':'开启设备管理？',enabled?'将停止所有暂停和限速规则，保留配置。':
					'会启用 '+active.length+' 条规则。请确认没有误选当前管理设备或下游路由器。',()=>
					commit(()=>uci.set(config,'main','enabled',enabled?'0':'1'),enabled?[]:active,enabled?[]:active));
			}));
		} else panel.appendChild(hint('当前账号仅可查看。'));

		function edit(rule) {
			if (busy || !writable) return;
			const r = model(rule), sid = r['.name'];
			const mac = E('input',{type:'text',placeholder:'例如 02:00:00:00:00:01',maxlength:17});
			mac.value = r.mac || '';
			mac.readOnly = !!sid && !!policy.mac(r.mac);
			const active = E('input',{type:'checkbox'});
			active.checked = r.enabled!=='0';
			const mode = select(Object.entries(title),r.mode);
			const start = E('input',{type:'time',value:r.start||''});
			const end = E('input',{type:'time',value:r.end||''});
			const windowHint = hint('');
			const times = E('div',{},[E('label',{},['开始暂停',start]),E('label',{},['恢复上网',end]),windowHint]);
			function updateTime() {
				times.hidden = mode.value!=='schedule';
				windowHint.textContent = '每天按路由器本地时间暂停 · '+(policy.window(start.value,end.value)||'请选择不同的起止时间');
			}
			for (const el of [mode,start,end]) el.addEventListener('input',updateTime);
			updateTime();
			const port = select([['','未选择'],...[1,2,3,4].map(i=>['lan'+i,'LAN '+i])],r.port);
			const qos = E('details',{},[E('summary',{},'硬件限速和优先级'),hint('实验功能由 RTL8372N 交换机处理，非 NPU 原生。0 表示不限速。上传限制也可能影响跨网段和访问路由器的流量。'),
				E('label',{},['实际接入端口',port])]);
			qos.open = !!(+r.upload || +r.download || +r.priority);
			const limits = {};
			for (const [key,label] of [['upload','上传 Mbps'],['download','下载 Mbps'],['priority','下行优先级（0 保持原队列）']]) {
				const input = limits[key] = E('input',{type:'number',min:0,max:key==='priority'?7:2500,step:1,value:r[key]});
				const supported = key==='upload' || current.status?.[key+'_supported']===true;
				input.disabled = !supported;
				qos.appendChild(E('label',{},[label,input]));
				if (!supported && r[key]!=='0') {
					qos.open = true;
					qos.appendChild(action('清除不兼容的'+label,ev=>{ input.value='0';ev.currentTarget.disabled=true; }));
				}
			}
			if (limits.download.disabled || limits.priority.disabled)
				qos.appendChild(hint('当前驱动未确认支持的选项已停用，不会改用软件限速。'));
			const warning = E('p',{role:'alert'});
			function save() {
				const values = {mac:policy.mac(mac.value.trim()),enabled:active.checked?'1':'0',mode:mode.value,
					upload:limits.upload.value,download:limits.download.value,priority:limits.priority.value};
				if (values.mode==='schedule') Object.assign(values,{start:start.value,end:end.value});
				if (port.value) values.port = port.value;
				const other = rules.filter(d=>d['.name']!==sid);
				warning.textContent = policy.validate(values,current.status) ||
					(other.some(d=>policy.mac(d.mac)===values.mac)?'已有该设备的规则，请编辑原规则。':'');
				if (warning.textContent) return;
				confirm('确认设备规则',values.mac+' · '+summary(values)+(enabled?'。可能中断目标设备的网络。':'。总开关仍关闭，规则暂不生效。'),()=>{
					commit(()=>{
						const id = sid || uci.add(config,'device');
						for (const [key,value] of Object.entries(values)) uci.set(config,id,key,value);
						if (!values.port && sid) uci.unset(config,id,'port');
					},[values],values.enabled==='1'?[values]:[]);
				});
			}
			const buttons = [action('取消',()=>ui.hideModal()),action('核对规则',save,true)];
			const form = E('div',{class:'sr-editor'},[
				E('label',{},['设备 MAC',mac]),E('label',{},[active,' 启用这条规则']),
				E('label',{},['联网方式',mode]),times,hint('允许上网会保留限速。二次 NAT 后无法区分下游终端，请勿误选整台路由器。'),qos,warning,
				E('div',{class:'button-row'},buttons)
			]);
			form.addEventListener('input',()=>{ warning.textContent=''; });
			if (sid) form.appendChild(E('details',{},[E('summary',{},'更多操作'),action('移除规则',()=>
				confirm('移除设备规则？',r.mac+' 的暂停和限速设置将被移除。',()=>commit(()=>uci.remove(config,sid),[],[])))]));
			ui.showModal(sid?'编辑设备规则':'添加设备规则',[form]);
		}
		const list = E('section',{class:'yx-card'},E('h3',{},'设备规则'));
		if (writable) list.appendChild(action('添加规则',()=>edit({})));
		if (!rules.length) list.appendChild(hint('暂无规则。也可以从设备列表选择终端。'));
		for (const r of rules) {
			const line = E('div',{class:'yx-row'},[E('b',{},text(r.mac)),text(summary(r))]);
			if (writable) line.appendChild(action('编辑',()=>edit(r)));
			const problem = policy.validate(model(r),initial.status);
			if (problem) line.appendChild(hint(problem));
			list.appendChild(line);
		}
		root.appendChild(list);
		if (requested && writable) {
			const found = rules.filter(r=>policy.mac(r.mac)===requested);
			history.replaceState(history.state,'',location.pathname);
			if (found.length>1) notice.textContent = '该设备存在重复规则，请先清理。';
			else window.setTimeout(()=>{if (root.isConnected) edit(found[0] || {mac:requested});},0);
		}
		return root;
	}
});
