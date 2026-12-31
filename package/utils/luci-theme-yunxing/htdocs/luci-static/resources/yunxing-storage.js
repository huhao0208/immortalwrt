'use strict';
'require baseclass';

return baseclass.extend({
	disks(blocks, mounts) {
		if (!blocks || blocks.error || !Array.isArray(mounts?.result)) return null;
		const disks = new Map();
		for (const block of Object.values(blocks)) {
			if (/^\/dev\/sd[a-z]+\d*$/.test(block?.dev) && block.type!=='swap')
				disks.set(block.dev,{...block,mount:null,avail:null});
		}
		for (const mount of mounts.result) {
			if (/^\/dev\/sd[a-z]+\d*$/.test(mount?.device) && typeof mount.mount==='string' && mount.mount.startsWith('/'))
				disks.set(mount.device,{...disks.get(mount.device),dev:mount.device,...mount});
		}
		return [...disks.values()];
	},

	// Do not generate shares from mount points. Only accept existing LAN-only,
	// non-guest shares below an explicitly mounted external filesystem.
	unsafe(config, disks) {
		const entries = Object.values(config || {});
		const globals = entries.filter(s=>s?.['.type']==='globals');
		const shares = entries.filter(s=>s?.['.type']==='share');
		if (globals.length!==1) return '无法确认共享配置，请先检查 SMB 设置。';
		const g = globals[0];
		if (String(g.interface ?? 'lan').trim()!=='lan') return '请先把 SMB 监听接口设为 lan。';
		if (!['0','no','false'].includes(g.allow_guest_ipc ?? '0')) return '请先关闭访客 IPC 访问。';
		if (!shares.length) return '请先在共享配置里指定子目录，并关闭访客访问。';
		for (const s of shares) {
			if (!['no','0'].includes(s.guest_ok)) return '请明确关闭每一个共享目录的访客访问。';
			const path = String(s.path || '').replace(/\/+$/,'');
			if (!Array.isArray(disks) || /[\r\n\\]/.test(path) || path.trim()!==path || !path.startsWith('/') || path.slice(1).split('/').some(p=>!p || p==='.' || p==='..') ||
				!disks.some(d=>d.mount && d.mount!=='/' && path.startsWith(d.mount+'/')) ||
				disks.some(d=>d.mount===path))
				return '请为每项共享选择已挂载 USB 盘内的子目录，不能使用整盘根目录。';
		}
		return '';
	},

	bytes(value) {
		if (!Number.isFinite(value) || value<0) return '—';
		if (value<1048576) return Math.round(value/1024)+' KiB';
		const unit = value>=1099511627776?4:value>=1073741824?3:2;
		return (value/1024**unit).toFixed(1)+' '+['','','MiB','GiB','TiB'][unit];
	}
});
