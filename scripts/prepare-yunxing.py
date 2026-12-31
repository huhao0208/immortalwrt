"""Prepare pinned LuCI and packages feeds before SR1010 defconfig."""
from pathlib import Path

def replace(path, old, new):
    file = Path('feeds') / path
    data = file.read_text()
    if new in data:
        return
    if data.count(old) != 1:
        raise SystemExit(f'Unexpected feed revision: {file}')
    file.write_text(data.replace(old, new))

replace('luci/modules/luci-mod-status/ucode/template/admin_status/index.ut',
        "ui.instantiateView('status/index');", """if (L.env.media === '/luci-static/yunxing' && new URLSearchParams(location.search).get('yx') !== 'native') {
            document.querySelector('h2[name="content"]').hidden = true;
            ui.instantiateView('yunxing');
        } else {
            ui.instantiateView('status/index');
        }""")

replace('luci/applications/luci-app-package-manager/htdocs/luci-static/resources/view/package-manager.js',
        "}, _('Remove…'));", """}, _('Remove…'));
            if (L.env.media === '/luci-static/yunxing') {
                btn = E('details', {}, [E('summary', {}, '管理'), btn]);
            }""")

# The pinned ksmbd feed uses a Kconfig select, which otherwise overrides
# CONFIG_PACKAGE_wsdd2=n. Keep discovery optional on this target only.
replace('packages/net/ksmbd-tools/Makefile',
        'define Package/ksmbd-server/config\n  select PACKAGE_wsdd2\nendef',
        'define Package/ksmbd-server/config\n  select PACKAGE_wsdd2 if !TARGET_zte_zx279133\nendef')
