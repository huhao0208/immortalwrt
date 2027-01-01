"""Build the public, device-independent generator from an explicit source list."""
import base64
import gzip
import hashlib
import io
from pathlib import Path
import tarfile

root = Path(__file__).resolve().parent
ap = root / 'xiaomi'
cron = (ap / 'cron.entry').read_bytes().strip()
if b"'" in cron or b'\n' in cron:
    raise ValueError('Expected a single shell-quoted cron entry')
template = (root / 'install-xiaomi.sh.in').read_bytes().replace(b'@CRON@', cron)
if not template.endswith(b'__PAYLOAD__\n'):
    raise ValueError('Missing payload marker')
sources = {'template': template}
for name in 'snapshot lights wifi-info wifi-view wifi-change wifi-change.lua restore'.split():
    file = ap / name
    if file.is_symlink():
        raise ValueError(name)
    sources['files/' + name] = file.read_bytes()
buf = io.BytesIO()
with tarfile.open(fileobj=buf, mode='w', format=tarfile.USTAR_FORMAT) as archive:
    for name, data in sources.items():
        item = tarfile.TarInfo(name)
        item.size = len(data)
        item.mode = 0o600
        archive.addfile(item, io.BytesIO(data))
payload = gzip.compress(buf.getvalue(), mtime=0)
header = (root / 'generate-xiaomi.sh.in').read_bytes()
out = root.parent / 'downloads' / 'generate-xiaomi.sh'
out.write_bytes(header.replace(b'@SOURCE_SHA@', hashlib.sha256(payload).hexdigest().encode())
                + base64.encodebytes(payload))
out.with_suffix('.sha256').write_text(hashlib.sha256(out.read_bytes()).hexdigest() + '  ' + out.name + '\n')
