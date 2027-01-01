'use strict';
'require baseclass';
'require ui';
'require uci';

return baseclass.extend({
	async __init__() {
		// LuCI reuses the dialog node. Leave native actions and confirmation handlers intact.
		const modal=document.querySelector('#modal_overlay > .modal');
		if (modal) {
			const boundLogins=new WeakSet();
			const styleExpiry=()=>{
				const title=modal.querySelector(':scope > h4');
				const message=modal.querySelector(':scope > .alert-message.warning');
				const login=modal.querySelector(':scope > .right > .btn.primary');
				if (!title || !message || !login || title.textContent!==_('Session expired')) return;
				modal.classList.add('yx-expiry');
				title.id='yx-expiry-title';
				modal.setAttribute('aria-labelledby',title.id);
				if (document.documentElement.lang.startsWith('zh')) {
					title.textContent='登录已过期';
					message.textContent='请重新登录，继续管理云星 Max。';
					login.textContent='重新登录';
				}
				login.setAttribute('role','button');
				login.tabIndex=0;
				if (boundLogins.has(login)) return;
				boundLogins.add(login);
				login.addEventListener('keydown',event=>{
					if (event.key==='Enter' || event.key===' ') {
						event.preventDefault();
						if (!event.repeat) login.click();
					}
				});
			};
			new MutationObserver(()=>{
				if (modal.getAttribute('aria-labelledby')==='yx-expiry-title' && !modal.classList.contains('yx-expiry'))
					modal.removeAttribute('aria-labelledby');
				styleExpiry();
			}).observe(modal,{childList:true});
			styleExpiry();
		}
		const tree = await ui.menu.load();
		const admin = tree.children?.admin;
		const header = document.querySelector('body > header');
		if (!admin || !header || !admin.children?.status?.children?.overview?.satisfied)
			return;

		const indicators=document.querySelector('body > header #indicators');
		if (indicators) {
			const syncButton=()=>{
				const button=indicators.querySelector('[data-indicator="poll-status"][data-clickable]');
				if (!button) return;
				button.setAttribute('role','button');
				button.tabIndex=0;
				button.title=button.dataset.style==='active'?'暂停自动刷新':'恢复自动刷新';
			};
			indicators.addEventListener('keydown',event=>{
				if (event.target.dataset.indicator==='poll-status' && (event.key==='Enter' || event.key===' ')) {
					event.preventDefault();
					if (!event.repeat) event.target.click();
				}
			});
			new MutationObserver(syncButton).observe(indicators,{subtree:true,childList:true,attributeFilter:['data-style']});
			syncButton();
		}
		const path = L.env.dispatchpath.slice(1).join('/');
		const onHome = path === 'status/yxhome';
		const port=new URLSearchParams(location.search).get('yxport');
		if (path==='network/network' && /^(wan|eth0|lan[1-4])$/.test(port)) {
			const view=document.querySelector('#view');
			const tab=port==='wan'?'interface':'device';
			const observer=new MutationObserver(locate);
			function locate() {
				const link=view.querySelector('li[data-tab="'+tab+'"] a');
				const table=view.querySelector('#cbi-network-'+tab);
				if (!link || !table?.querySelector('tr[data-sid]')) return;
				observer.disconnect();
				link.click();
				// Only select the tab. Configuring an unconfigured port would create a UCI section.
				const row=[...table.querySelectorAll('tr[data-sid]')].find(tr=>{
					const sid=tr.dataset.sid;
					return tab==='interface'?sid==='wan':sid==='dev:'+port || uci.get('network',sid,'name')===port;
				});
				if (row) {
					row.classList.add('yx-selected-port');
					requestAnimationFrame(()=>row.scrollIntoView({block:'center'}));
				}
			}
			observer.observe(view,{childList:true,subtree:true});
			locate();
			setTimeout(()=>observer.disconnect(),10000);
		}
		const dashboard = admin.children.status.children.yxhome?.satisfied;
		const target = L.url('admin', 'status', 'yxhome');
		if (dashboard && path === 'status/overview' && !location.search && !location.hash) {
			location.replace(target);
			return;
		}
		if (!dashboard) return;
		const main = document.querySelector('#maincontent');
		if (main && ['system/flash','system/fwupdate','system/zte-fwslot'].includes(path))
			main.prepend(E('div', {class:'yx-warning'}, '当前仅更换了主题。旧版升级可能覆盖原厂系统，请勿直接刷入固件。'));
		if (path==='status/processes') {
			const view=document.querySelector('#view');
			const search=E('input',{type:'search',placeholder:'搜索进程、PID 或用户名','aria-label':'搜索进程'});
			const count=E('span',{'aria-live':'polite'});
			const tools=E('div',{class:'yx-process-tools'},[search,count]);
			const empty=E('p',{},'没有匹配的进程，试试其他名称或 PID。');
			empty.hidden=true;
			function filter() {
				const query=search.value.trim().toLowerCase();
				let total=0, visible=0;
				for (const row of view.querySelectorAll('tr.yx-process')) {
					total++;
					row.hidden=!!query && ![0,1,2].some(i=>row.cells[i].textContent.toLowerCase().includes(query));
					if (!row.hidden) visible++;
				}
				empty.hidden=!query || visible>0;
				count.textContent=query?visible+' / '+total+' 个进程':total+' 个进程';
			}
			search.addEventListener('input',filter);
			let rowCount=0;
			function prepare() {
				const table=view.querySelector('table.table');
				if (!table || (!tools.isConnected && !table.rows[1])) return;
				if (!tools.isConnected) {
					table.before(tools,empty);
					const head=table.rows[0]?.cells;
					if (head?.length===6) {
						head[3].textContent='CPU';
						head[4].textContent='内存';
					}
				}
				// LuCI can remove rows without appending replacements.
				let changed=rowCount!==table.rows.length;
				rowCount=table.rows.length;
				for (const row of table.querySelectorAll('tr:not(.yx-process)')) {
					const actions=row.cells[5]?.querySelector(':scope > div');
					if (!actions?.querySelector('button')) continue;
					row.classList.add('yx-process');
					const more=E('details',{class:'yx-process-menu',name:'yx-actions'},E('summary',{'aria-label':'管理进程 '+row.cells[0].textContent},'管理'));
					actions.replaceWith(more);
					more.appendChild(actions);
					const command=row.cells[2].firstElementChild;
					if (command && command.textContent.length>36) {
						const summary=E('summary',{},document.createTextNode(command.textContent.split(/\s+/)[0]));
						const expanded=E('details',{class:'yx-command'},summary);
						command.replaceWith(expanded);
						expanded.appendChild(command);
					}
					changed=true;
				}
				if (changed) filter();
			}
			// Keep LuCI's original buttons. Cancel before the native handler sends a signal.
			view.addEventListener('click',event=>{
				const btn=event.target.closest('.yx-process-menu button');
				if (!btn) return;
				const pid=btn.closest('tr').cells[0].textContent;
				if (!window.confirm('确认对进程 '+pid+' 执行“'+btn.textContent+'”？这可能导致网络或管理页面中断。')) {
					event.preventDefault();
					event.stopImmediatePropagation();
				}
			},true);
			new MutationObserver(prepare).observe(view,{childList:true,subtree:true});
			prepare();
		}
		if (path === 'system/package-manager') {
			const view = document.querySelector('#view');
			if (view) {
				const fold = () => {
					for (const cell of view.querySelectorAll('#packages td:nth-child(4)')) {
						if (cell.firstElementChild?.classList.contains('yx-description') || cell.textContent.length<=110) continue;
						const summary=E('summary',{},document.createTextNode(cell.textContent.slice(0,80).trim()+'…'));
						const more=E('details',{class:'yx-description'},summary);
						more.append(...cell.childNodes);
						cell.appendChild(more);
					}
					for (const button of view.querySelectorAll('.cbi-button-negative[data-package]')) {
						if (button.closest('details')) continue;
						const box = E('details',{class:'yx-admin',name:'yx-packages'},E('summary',{'aria-label':'管理 '+button.dataset.package},'管理'));
						button.replaceWith(box);
						box.appendChild(button);
					}
				};
				fold();
				new MutationObserver(fold).observe(view,{childList:true,subtree:true});
			}
		}
		const tab = onHome ? new URLSearchParams(location.search).get('yx') || 'home'
			: /^(services\/|system\/package-manager)/.test(path) ? 'apps' : 'settings';
		const url = target;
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
		// Keep Bootstrap's secondary tabs. Only the duplicate top level is hidden.
		const view=document.querySelector('#view');
		if (view && !onHome) {
			// Keep focus on the trigger when closing non-destructive disclosures.
			view.addEventListener('keydown',event=>{
				if (event.key!=='Escape' || event.defaultPrevented) return;
				const box=event.target.closest('details[open]:is(.yx-admin,.yx-process-menu,.yx-description,.yx-command)');
				if (box) {
					box.open=false;
					box.querySelector('summary').focus();
				}
			});
			let frame=0;
			const fit=()=>{
				if (frame) return;
				frame=requestAnimationFrame(()=>{
					frame=0;
					for (const table of view.querySelectorAll('table.table:not(.yx-scroll,#packages)')) {
						// LuCI supplies data-title per cell. Keep sortable and custom grids intact.
						const row=table.querySelector(':scope > tbody > .tr:not(.placeholder) > td.td, :scope > .tr:not(.placeholder) > td.td');
						if (row && !table.classList.contains('yx-records') && (row.hasAttribute('data-title') || table.classList.contains('cbi-section-table')) &&
							!table.querySelector('th button,th input,th a') && path!=='status/processes') {
							// nftables supplies headings only; carry them down to the stacked fields.
							if (table.classList.contains('nft-rules')) {
								const headings=table.rows[0].cells;
								for (const tr of table.rows) {
									if (tr.cells.length!==headings.length || tr===table.rows[0]) continue;
									for (const cell of tr.cells)
										cell.dataset.title=headings[cell.cellIndex].textContent.trim();
								}
							}
							table.classList.add('yx-records');
						}
						if (table.offsetWidth>table.parentElement.clientWidth+1)
							table.classList.add('yx-scroll');
					}
				});
			};
			function reveal(tab) {
				const bar=tab.parentElement;
				if (bar.scrollWidth<=bar.clientWidth) return;
				const dx=tab.getBoundingClientRect().left-bar.getBoundingClientRect().left;
				if (dx<0 || dx+tab.offsetWidth>bar.clientWidth)
					bar.scrollLeft+=dx-(bar.clientWidth-tab.offsetWidth)/2;
			}
			function revealActive() {
				for (const tab of document.querySelectorAll('#tabmenu .active,.cbi-tabmenu>.cbi-tab,.tabs>.active'))
					if (tab.offsetWidth) reveal(tab);
			}
			requestAnimationFrame(revealActive);
			window.addEventListener('resize',revealActive);
			document.addEventListener('click',event=>{
				const tab=event.target.closest('.cbi-tabmenu>li,.tabs>li');
				if (tab) requestAnimationFrame(()=>reveal(tab));
			});
			fit();
			new MutationObserver(fit).observe(view,{childList:true,subtree:true});
			window.addEventListener('resize',fit);
		}
		document.body.classList.add('yunxing');
	}
});
