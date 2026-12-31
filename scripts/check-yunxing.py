"""Check policy and LuCI files inside a built SR1010 SquashFS using the build host tools."""
from pathlib import Path
import runpy
import struct
import subprocess
import sys

image = Path(sys.argv[1])
pack = runpy.run_path('target/linux/zte/mkfw/sr1010-mkfw.py')
header, _ = pack['load_template'](image)
offset, = struct.unpack_from('<I', header, pack['H_FS_FILEOFS'])
tool = 'staging_dir/host/bin/unsquashfs4'
checks = {
    'usr/share/rpcd/acl.d/luci-app-srpolicy.json': '/var/run/srpolicy/status.json',
    'usr/share/luci/menu.d/luci-app-srpolicy.json': 'admin/network/srpolicy',
    'www/luci-static/resources/srpolicy.js': 'download_supported',
    'www/luci-static/resources/view/srpolicy.js': 'uci-applied',
    'etc/config/srpolicy': "option enabled '0'",
    'etc/init.d/srpolicy': 'srpolicy.main.enabled',
    'usr/libexec/srpolicy/apply': 'flower skip_sw',
    'usr/libexec/srpolicy/plan.jq': 'invalid_rate',
    'usr/libexec/srpolicy/flows.awk': 'OFFLOAD',
    'etc/uci-defaults/30_luci-theme-yunxing': 'luci.themes.Yunxing',
    'etc/uci-defaults/99-zx279133-theme': 'luci.themes.Yunxing',
    'usr/share/ucode/luci/template/themes/yunxing/header.ut': 'themes/bootstrap/header',
    'usr/share/ucode/luci/template/themes/yunxing/footer.ut': 'yunxing-menu',
    'usr/share/ucode/luci/template/themes/yunxing/sysauth.ut': 'themes/bootstrap/sysauth',
    'usr/share/ucode/luci/template/admin_status/index.ut': '/luci-static/yunxing',
    'www/luci-static/resources/yunxing-menu.js': 'yx-nav',
    'www/luci-static/resources/view/yunxing.js': 'getDHCPLeases',
    'www/luci-static/resources/view/package-manager.js': '/luci-static/yunxing',
    'www/luci-static/yunxing/style.css': '.yx-card',
    'www/luci-static/bootstrap/cascade.css': 'header',
}
for path, marker in checks.items():
    content = subprocess.check_output([tool, '-offset', str(offset), '-cat', image, path])
    if path == 'etc/config/srpolicy':
        defaults = Path('package/utils/sr1010-policy/files/config').read_bytes()
        if content != defaults or [s.strip() for s in content.splitlines() if b'enabled' in s] != [marker.encode()]:
            raise SystemExit('Unexpected srpolicy defaults in firmware')
    if marker.encode() not in content:
        raise SystemExit(f'Missing expected content in {path}')
    print(f'OK {path}')
