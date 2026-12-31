"""Validate a candidate against the verified SR1010 v1.2.0 bootloader."""
import hashlib
import runpy
import struct
import sys
from pathlib import Path

m = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'target/linux/zte/mkfw/sr1010-mkfw.py'))
image = Path(sys.argv[1])
data = image.read_bytes()
hdr, boot = m['load_template'](image)
def field(name):
    return struct.unpack_from('<I', hdr, m['H_' + name])[0]

def check(ok, name):
    if not ok:
        raise SystemExit('Invalid SR1010 image: ' + name)

check(hashlib.sha256(boot).hexdigest() == 'b79ac09c3a6ca21c9daf2093dac7eb5392ac90bc9e1a2d605f433e03cdf1748b', 'bootloader')
check(field('BOOT_INCLUDED') == 0 and field('UBOOT_CRC') == m['crc32'](boot), 'boot flags/CRC')
check(hdr[m['H_PRODUCT']:].split(b'\0')[0] == b'ZXSLC SR1010', 'model')
check(len(data) == m['BODY_OFS'] + field('FW_SIZE') and len(data) < m['SLOT_SIZE'], 'length')
for key in ('CRC', 'CRC2'):
    check(field(key) == m['crc32'](hdr[:m['H_' + key]]), key)
end = m['BODY_OFS'] + len(boot)
for part in ('KERNEL', 'FS'):
    start = field(part + '_FILEOFS')
    size = field(part + '_SIZE')
    check(end <= start and size > 0 and start + size <= len(data), part + ' bounds')
    end = start + size
    check(field(part + '_CRC') == m['crc32'](data[start:end]), part + ' CRC')
check(end == len(data) and data[start:start+4] == b'hsqs', 'squashfs')
print(hashlib.sha256(data).hexdigest(), image.name, sep='  ')
