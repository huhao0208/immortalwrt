"""Apply the two theme-specific hooks to the pinned LuCI feed before compiling."""
from pathlib import Path

def replace(path, old, new):
    file = Path('feeds/luci') / path
    data = file.read_text()
    if new in data:
        return
    if data.count(old) != 1:
        raise SystemExit(f'Unexpected LuCI revision: {file}')
    file.write_text(data.replace(old, new))

replace('modules/luci-mod-status/ucode/template/admin_status/index.ut',
        "ui.instantiateView('status/index');", """if (L.env.media === '/luci-static/yunxing' && new URLSearchParams(location.search).get('yx') !== 'native') {
            document.querySelector('h2[name="content"]').hidden = true;
            ui.instantiateView('yunxing');
        } else {
            ui.instantiateView('status/index');
        }""")

replace('applications/luci-app-package-manager/htdocs/luci-static/resources/view/package-manager.js',
        "}, _('Remove…'));", """}, _('Remove…'));
            if (L.env.media === '/luci-static/yunxing') {
                btn = E('details', {}, [E('summary', {}, '管理'), btn]);
            }""")
