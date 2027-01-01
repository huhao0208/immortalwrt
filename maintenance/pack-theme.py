"""Package only the checked public theme files with neutral archive metadata."""
from pathlib import Path
from hashlib import sha256
import gzip
import re
import tarfile

root = Path(__file__).resolve().parent
theme = root / 'yunxing-lite'
version = re.search(r'· (\d+\.\d+\.\d+)$', (theme / 'README.md').read_text().splitlines()[0])[1]
paths = ['README.md', 'install.sh', 'rollback.sh', 'files.sha256']
for line in (theme / 'files.sha256').read_text().splitlines():
    digest, name = line.split()
    path = theme / 'files' / name
    if path.resolve() != path or not path.is_relative_to(theme / 'files') or sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(name)
    paths.append('files/' + name)
if len(set(paths)) != 11 or set(paths) != {str(p.relative_to(theme)) for p in theme.rglob('*') if p.is_file()}:
    raise ValueError('Unexpected theme contents')
out = root / 'downloads' / f'yunxing-lite-{version}.tar.gz'
with out.open('wb') as raw, gzip.GzipFile(filename='', fileobj=raw, mode='wb', mtime=0) as gz:
    with tarfile.open(fileobj=gz, mode='w', format=tarfile.USTAR_FORMAT) as tar:
        for name in sorted(paths):
            path = theme / name
            if path.is_symlink():
                raise ValueError(name)
            item = tarfile.TarInfo('yunxing-lite/' + name)
            item.size = path.stat().st_size
            item.mode = 0o755 if name.endswith('.sh') else 0o644
            with path.open('rb') as source:
                tar.addfile(item, source)
out.with_suffix('').with_suffix('.sha256').write_text(sha256(out.read_bytes()).hexdigest() + '  ' + out.name + '\n')
