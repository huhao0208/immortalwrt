'use strict';
'require baseclass';
'require ui';

return baseclass.extend({
	async __init__() {
		const tree = await ui.menu.load();
		const admin = tree.children?.admin;
		const header = document.querySelector('body > header');
		if (!admin || !header || !admin.children?.status?.children?.overview?.satisfied)
			return;

		const path = L.env.dispatchpath.slice(1).join('/');
		const onHome = path === 'status/overview';
		const tab = onHome ? new URLSearchParams(location.search).get('yx') || 'home'
			: /^(services\/|system\/package-manager)/.test(path) ? 'apps' : 'settings';
		const url = L.url('admin', 'status', 'overview');
		const nav = E('nav', { class: 'yx-nav', 'aria-label': '主导航' });
		const icons = [
			'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
			'M2 4h20v13H2zM12 17v4M7 21h10',
			'M4 7h16v14H4zM8 9V6a4 4 0 0 1 8 0v3',
			'M3 7h4m4 0h10M7 5h4v4H7zM3 17h10m4 0h4m-8-2h4v4h-4z'
		];
		['home','devices','apps','settings'].forEach((key,i) => {
			const link = E('a', { href: url + (i ? '?yx=' + key : '') });
			if (key === tab) link.setAttribute('aria-current','page');
			const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
			svg.setAttribute('viewBox','0 0 24 24');
			svg.setAttribute('aria-hidden','true');
			const shape = document.createElementNS(svg.namespaceURI,'path');
			shape.setAttribute('d', icons[i]);
			svg.appendChild(shape);
			link.append(svg, ['首页','设备','应用','设置'][i]);
			nav.appendChild(link);
		});
		header.querySelector('.brand').textContent = '云星 Max';
		header.appendChild(nav);
		const menu = document.querySelector('#topmenu');
		const more = E('details', { class: 'yx-more' }, E('summary', {}, '原生菜单'));
		header.insertBefore(more, menu);
		more.appendChild(menu);
		document.body.classList.add('yunxing');
	}
});
