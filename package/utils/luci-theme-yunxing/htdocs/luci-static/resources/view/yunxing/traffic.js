'use strict';
'require view';
'require ui';
'require rpc';
'require fs';
'require uci';
'require poll';
'require yunxing-storage as format';

const readClock = rpc.declare({object:'luci',method:'getUnixtime',expect:{result:0},reject:true});
const changes = rpc.declare({object:'uci',method:'changes',expect:{changes:{}},reject:true});
const text = v=>document.createTextNode(String(v ?? '—'));
const button = (label,click)=>E('button',{class:'btn',type:'button',click},text(label));
const note = label=>E('p',{class:'sr-hint'},text(label));
const count = v=>Number.isSafeInteger(v) && v>=0?v.toLocaleString():'—';
const config = 'srdpi';
const errors = {
	lan_unavailable:'局域网接口不可用，请检查连接。',
	engine_unavailable:'分析引擎不可用，请检查插件和依赖版本。',
	capture_unavailable:'无法启动采样，请检查局域网接口和服务日志。',
	capture_interrupted:'采样中断，请检查网络连接并刷新。'
};

async function installed() {
	try { return (await fs.stat('/etc/init.d/srdpi')).type==='file'; }
	catch (err) {
		if (err.name==='NotFoundError') return false;
		throw err;
	}
}

async function receipt() {
	const [raw,now] = await Promise.all([
		L.resolveDefault(fs.read('/var/run/srdpi/status.json'),null),L.resolveDefault(readClock(),null)
	]);
	if (!raw) return null;
	try {
		const data = JSON.parse(raw);
		if (!Number.isSafeInteger(data?.time) || !Number.isSafeInteger(now) || now<=0 ||
			data.time>now || now-data.time>120) return null;
		return data;
	} catch (err) {
		console.warn('Invalid srdpi report',err);
		return null;
	}
}

function samples(data) {
	const box = E('div');
	box.appendChild(note('可见包 '+count(data.packets)+' · 采样 '+count(data.sampled)+' · 连接样本 '+count(data.flows)));
	if (!Array.isArray(data.apps)) {
		box.appendChild(note('应用统计格式异常，请稍后刷新。'));
		return box;
	}
	if (!data.apps.length) box.appendChild(note('暂无可识别的样本。请稍后再看。'));
	for (const app of data.apps) {
		if (!app || typeof app.name!=='string') continue;
		box.appendChild(E('div',{class:'yx-row'},[
			E('b',{},text(app.name)),text(format.bytes(app.bytes)),
			E('small',{},text((app.category || '未分类')+' · '+count(app.flows)+' 个连接样本'))
		]));
	}
	return box;
}

return view.extend({
	handleSave:null,handleSaveApply:null,handleReset:null,
	load() { return ui.menu.load(); },
	async render(tree) {
		const menu = tree.children.admin.children;
		const basic = E('section',{class:'yx-card'},E('h3',{},'基础统计'));
		if (menu.services?.children?.nlbw?.satisfied)
			basic.appendChild(E('a',{href:L.url('admin','services','nlbw')},'按设备查看流量用量'));
		else basic.appendChild(note('未安装带宽监控或没有查看权限。'));
		const state = E('p',{role:'status'});
		const actions = E('div'), contents = E('div');
		const refresh = button('刷新',()=>update());
		const panel = E('section',{class:'yx-card'},[
			E('div',{class:'yx-panel-title'},[E('h3',{},'深度分析'),refresh]),note('仅采样路由器可见的流量。硬件加速和加密可能导致低估，不能用于计费。不保留网址或内容历史。'),
			state,actions,contents
		]);
		let busy = false, polling = false;
		const tick = ()=>document.hidden ? undefined : update();
		function monitor(on) {
			if (polling===on) return;
			if (on) poll.add(tick,30);
			else poll.remove(tick);
			polling=on;
		}
		function absent() {
			monitor(false);
			state.textContent='未安装 · 基础统计仍可独立使用。';
			contents.replaceChildren(note('可按需安装 sr1010-dpi。软件源不一定提供，请使用同次构建的 sr1010-optional-dpi 附件，核对版本和签名。'));
			actions.replaceChildren();
			if (menu.system?.children?.['package-manager']?.satisfied)
				actions.appendChild(E('a',{href:L.url('admin','system','package-manager')},'打开软件管理'));
		}
		function confirm(on) {
			if (busy || !L.hasViewPermission()) return;
			ui.showModal(on?'开启深度分析？':'关闭深度分析？',[
				note(on?'本地采样会使用额外的处理器和内存资源。':'停止采样，不影响基础流量统计。'),
				E('div',{class:'button-row'},[button('取消',()=>ui.hideModal()),button('保存并应用',()=>{ui.hideModal();apply(on);})])
			]);
		}
		async function apply(on) {
			if (!L.hasViewPermission() || busy) return;
			busy=true;
			refresh.disabled=true;
			actions.replaceChildren();
			monitor(false);
			try {
				if (!await installed()) { absent(); busy=false; refresh.disabled=false; return; }
				if (Object.keys(await changes()).length) throw new Error('有未应用的更改，请先处理后刷新。');
				const fresh = (await uci.callLoad(config)).main;
				if (fresh?.['.type']!=='analysis'||fresh.enabled!==(on?'0':'1'))
					throw new Error('配置已变化，请刷新后再操作。');
				uci.set(config,'main','enabled',on?'1':'0');
				await uci.save();
				const delta = Object.keys(await changes());
				if (delta.length!==1 || delta[0]!==config) throw new Error('待应用配置不一致，未自动应用。');
				state.textContent='等待应用。若取消或失败，请检查待应用的更改并重新加载页面。';
				ui.changes.apply(true);
			} catch (err) {
				state.textContent='未完成。'+(err.message || '请检查权限并重新加载。');
				busy=false; refresh.disabled=false;
			}
		}
		async function update() {
			if (busy) return;
			busy=true;
			refresh.disabled=true;
			try {
				if (!await installed()) return absent();
				uci.unload(config);
				await uci.load(config);
				const main = uci.get(config,'main');
				if (main?.['.type']!=='analysis' || !['0','1'].includes(main.enabled))
					throw new Error('配置不可用，请检查插件版本。');
				const on = main.enabled==='1';
				const data = await receipt();
				actions.replaceChildren();
				contents.replaceChildren();
				if (L.hasViewPermission()) actions.appendChild(button(on?'关闭深度分析':'开启深度分析',()=>confirm(!on)));
				else actions.appendChild(note('当前账号仅可查看。'));
				if (data?.state==='error')
					state.textContent='采样失败 · '+(errors[data.reason] || String(data.reason || '请检查插件和接口。'));
				else if (!on)
					state.textContent=data?.state==='disabled'?'已关闭':'配置已关闭 · 尚未确认服务停止。';
				else if (data?.state!=='running')
					state.textContent='尚未确认采样 · 状态缺失、过期或服务未运行。';
				else {
					state.textContent='采样中 · '+new Date(data.time*1000).toLocaleTimeString()+' 更新';
					contents.appendChild(samples(data));
					contents.appendChild(note('从本次启动起累计，同一连接可能多次计入。卸载前请先关闭分析。'));
				}
				monitor(on && data?.state==='running');
			} catch (err) {
				monitor(false);
				actions.replaceChildren();
				contents.replaceChildren();
				state.textContent='无法确认插件状态，请检查权限或刷新。';
				console.warn('Cannot read srdpi',err);
			} finally {
				busy=false; refresh.disabled=false;
			}
		}
		await update();
		return E('div',{class:'yx sr-policy'},[E('h2',{},'流量分析'),basic,panel]);
	}
});
