'use strict';
'require view';
'require rpc';
'require ui';
'require uci';
'require poll';
'require yunxing-storage as storage';

const block = rpc.declare({object:'luci',method:'getBlockDevices',reject:true});
const mounts = rpc.declare({object:'luci',method:'getMountPoints',reject:true});
const list = rpc.declare({object:'rc',method:'list',params:['name'],reject:true});
const init = rpc.declare({object:'rc',method:'init',params:['name','action'],reject:true});
const changes = rpc.declare({object:'uci',method:'changes',expect:{changes:{}},reject:true});
const text = v=>document.createTextNode(String(v ?? '—'));
const row = (k,v)=>E('div',{class:'yx-row'},[text(k),E('b',{},text(v))]);
const button = (label,click)=>E('button',{type:'button',class:'btn',click},text(label));
const flag = value=>value===true?'已开启':value===false?'已关闭':'未确认';
const service = async ()=>(await list('ksmbd')).ksmbd;
async function disks() {
	const [b,m] = await Promise.all([block(),mounts()]);
	return storage.disks(b,m);
}

return view.extend({
	handleSave:null,handleSaveApply:null,handleReset:null,
	load() { return ui.menu.load(); },
	async render(tree) {
		const menu = tree.children.admin.children;
		const smb = menu.services?.children?.ksmbd;
		const system = menu.system?.children;
		const canWrite = L.hasViewPermission() && smb?.satisfied && !smb.readonly &&
			system?.system?.satisfied && !system.system.readonly;
		const driveList = E('div');
		const event = E('p',{role:'status'});
		const status = E('div');
		const message = E('p',{role:'status'});
		const controls = E('div');
		const refresh = button('刷新',()=>update(true));
		const diskPanel = E('section',{class:'yx-card'},[E('div',{class:'yx-panel-title'},[E('h3',{},'外接存储'),refresh]),event,driveList]);
		const sharePanel = E('section',{class:'yx-card'},[E('h3',{},'文件共享 · SMB'),status,message,controls]);
		if (system?.mounts?.satisfied) diskPanel.appendChild(E('a',{href:L.url('admin','system','mounts')},'管理挂载点'));
		if (smb?.satisfied) sharePanel.appendChild(E('a',{href:L.url('admin','services','ksmbd')},'配置共享目录'));
		let busy = false, previous = null;
		function draw(items, rc) {
			driveList.replaceChildren();
			if (!items) event.textContent='无法读取磁盘状态，请检查权限或稍后刷新。';
			else {
				const signature = items.map(d=>[d.dev,d.uuid,d.mount].join(':')).sort().join('|');
				event.textContent = previous!==null && signature!==previous?'磁盘或挂载状态已变化。':'';
				previous = signature;
				if (!items.length) driveList.append('未检测到可识别的 USB 磁盘。');
				for (const d of items) {
					const item = E('div',{class:'yx-disk'},[
						row(d.label || d.dev,d.type || '文件系统未知'),row('挂载位置',d.mount || '未挂载'),
						row('容量',storage.bytes(d.size)),row('可用',storage.bytes(d.avail))
					]);
					driveList.appendChild(item);
				}
			}
			status.replaceChildren(row('服务',rc?.running===true?'运行中':rc?.running===false?'已停止':'未确认'),row('开机启动',flag(rc?.enabled)));
			controls.replaceChildren();
			if (!smb?.satisfied) controls.append('未安装 SMB 管理组件或没有查看权限。');
			else if (!canWrite) controls.append('当前账号没有共享管理权限。');
			else if (typeof rc?.running!=='boolean'||typeof rc?.enabled!=='boolean') controls.append('无法确认服务状态，请刷新后再操作。');
			else {
				if (!rc.running || !rc.enabled) controls.appendChild(button('开启共享并设为自启',()=>ask(true)));
				if (rc.running || rc.enabled) controls.appendChild(button('停止共享并取消自启',()=>ask(false)));
			}
		}
		async function update(manual=false) {
			if (busy) return;
			busy = true;
			refresh.disabled = true;
			try {
				if (manual) message.textContent='';
				const [items,rc] = await Promise.all([L.resolveDefault(disks(),null),L.resolveDefault(service(),null)]);
				draw(items,rc);
			} finally { busy=false; refresh.disabled=false; }
		}
		function ask(on) {
			if (!canWrite || busy) return;
			ui.showModal(on?'开启局域网文件共享？':'停止文件共享？',[
				E('p',{},on?'仅启动已配置的共享，不会新增目录。请确认共享目录和用户权限。':'现有文件传输可能中断，请先确认没有设备正在写入。'),
				E('div',{class:'button-row'},[button('取消',()=>ui.hideModal()),button(on?'确认开启':'确认停止',()=>{ui.hideModal();toggle(on);})])
			]);
		}
		async function toggle(on) {
			if (!canWrite || busy) return;
			busy=true;
			refresh.disabled=true;
			controls.replaceChildren();
			message.textContent='正在核对共享服务…';
			try {
				const before = await service();
				if (typeof before?.enabled!=='boolean'||typeof before?.running!=='boolean') throw new Error('无法确认服务状态。');
				if (on) {
					if ((await changes()).ksmbd) throw new Error('请先处理未应用的共享设置。');
					const why = storage.unsafe(await uci.callLoad('ksmbd'),await disks());
					if (why) throw new Error(why);
					if (!before.running) await init('ksmbd','start');
					if (!(await service())?.running) throw new Error('未确认服务启动，未新增开机启动。');
					if (!before.enabled) await init('ksmbd','enable');
				} else {
					try { await init('ksmbd','stop'); }
					finally { await init('ksmbd','disable'); }
				}
				const checked = await service();
				message.textContent = checked?.enabled===on && checked?.running===on ?
					(on?'共享已运行并开启自启。':'共享已停止并取消自启。'):'操作未完全确认，请核对服务和开机启动状态。';
			} catch (err) {
				message.textContent='未完成。'+(err.message || '请检查共享配置和权限。');
			} finally {
				busy=false;
				await update();
			}
		}
		await update();
		poll.add(()=>document.hidden ? undefined : update(),30);
		return E('div',{class:'yx sr-policy'},[E('h2',{},'USB 存储'),diskPanel,sharePanel]);
	}
});
