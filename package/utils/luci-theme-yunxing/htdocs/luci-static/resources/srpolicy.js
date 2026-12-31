'use strict';
'require baseclass';

const reasons = {
	wrong_lan_port: '所选端口不属于局域网网桥，请核对接线和网桥。',
	tc_conflict: '端口已有冲突的流量规则，请先检查现有 QoS 设置。',
	needs_clsact: '端口队列不兼容，请检查已有的入口队列。',
	hardware_rejected: '硬件拒绝了规则，请检查端口和剩余硬件资源。',
	offload_unconfirmed: '未确认硬件接管，请核查驱动和端口。',
	downlink_driver_unavailable: '驱动未启用下行能力，请清除下行限速和优先级。',
	invalid_policy_or_network: '请检查重复规则、时间、限速值和上下行接口。',
	existing_connections_unconfirmed: '已有加速连接可能仍可用，请重新建立连接后验证。',
	check_hardware: '请先关闭管理并检查硬件规则是否已清理。',
	access_failed: '访问规则下发失败，请检查防火墙。'
};

return baseclass.extend({
	mac(value) {
		const mac = String(value || '').toLowerCase();
		return mac.length === 17 && /^[0-9a-f][02468ace](:[0-9a-f]{2}){5}$/.test(mac) && mac !== '00:00:00:00:00:00' ? mac : '';
	},

	window(start, end) {
		if (![start,end].every(s=>typeof s === 'string' && s.length === 5 && /^([01]\d|2[0-3]):[0-5]\d$/.test(s)) || start === end)
			return '';
		return start + ' 至 ' + (end < start ? '次日 ' : '') + end;
	},

	validate(rule, status) {
		if (!this.mac(rule.mac)) return '请填写有效的单播 MAC 地址。';
		if (!['allow','pause','schedule'].includes(rule.mode)) return '请选择上网方式。';
		if (rule.mode === 'schedule' && !this.window(rule.start,rule.end)) return '请填写不同的开始和结束时间。';
		if (![rule.upload,rule.download].every(n=>/^(0|[1-9]\d{0,3})$/.test(n) && Number(n)<=2500))
			return '限速应为 0 到 2500 的整数，0 表示不限速。';
		if (!/^[0-7]$/.test(rule.priority)) return '优先级范围为 0 到 7。';
		if ((rule.download !== '0' && status?.download_supported !== true) ||
			(rule.priority !== '0' && status?.priority_supported !== true))
			return '当前不支持已有的下行配置，请明确清除不兼容的值。';
		if ([rule.upload,rule.download,rule.priority].some(n=>n !== '0') && !/^lan[1-4]$/.test(rule.port))
			return '请指定终端实际接入的 LAN 端口。';
		return '';
	},

	// A status file reports the entire service, never proof for an individual MAC.
	report(status, now, after, enabled) {
		if (!Number.isSafeInteger(now) || now<=0 || !Number.isSafeInteger(status?.time) ||
			status.time > now || now-status.time > 120 ||
			(after && (!Number.isSafeInteger(after.begin) || after.begin<=0 || status.time < after.begin || status.time <= after.previous)))
			return '未确认 · 缺少新的全局回执，请稍后刷新。';
		const reason = Object.hasOwn(reasons,status.reason) ? reasons[status.reason] : '请检查接线和规则，必要时关闭管理并恢复原配置。';
		if (status.state === 'error') return '下发失败 · '+reason+' ('+String(status.reason || 'unknown')+')，可能已部分执行。';
		if (status.state === 'disabled' && !enabled) return '已关闭 · 后端已清理规则。';
		if (enabled && status.state === 'applied') return '全局规则已下发，单台设备效果尚未实测。';
		if (enabled && status.state === 'partial') return '部分生效 · '+reason;
		return '未确认 · 配置与全局状态不一致。';
	}
});
