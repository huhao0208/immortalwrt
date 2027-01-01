"""Two isolated controllers. No network, real device files or live credentials."""
import base64
import hashlib
import io
from pathlib import Path
import subprocess
import tarfile
import tempfile

root = Path(__file__).resolve().parent
tool = (root.parent / 'downloads/generate-xiaomi.sh').read_text()
roles = {'paired': ('key', 'snapshot'), 'lights': ('lights-key', 'lights'),
         'wifi': ('wifi-key', 'wifi-info'), 'view': ('view-key', 'wifi-view'),
         'change': ('change-key', 'wifi-change')}


def inspect(data, home, idx):
    head, payload = data.split(b'\n__PAYLOAD__\n')
    raw = base64.b64decode(payload)
    assert hashlib.sha256(raw).hexdigest().encode() in head and b'@CRON@' not in head
    subprocess.run(['sh', '-n'], input=head, check=True)
    with tarfile.open(fileobj=io.BytesIO(raw)) as t:
        names = {'peer', 'restore', 'wifi-change.lua'} | {v[1] for v in roles.values()}
        names.update(k + '.pub' for k in roles)
        assert len(t.getmembers()) == len(names) and set(t.getnames()) == names
        assert all(i.isfile() for i in t)
        assert t.extractfile('peer').read() == f'192.168.{idx}.1 02:00:00:00:00:0{idx}\n'.encode()
        for name in names:
            if name != 'peer' and not name.endswith('.pub'):
                assert t.extractfile(name).read() == (root/'xiaomi'/name).read_bytes()
        result = set()
        for role, (name, command) in roles.items():
            key = home/'yx-access'/name
            public = subprocess.check_output(['ssh-keygen', '-y', '-f', key]).split()[1]
            record = t.extractfile(role + '.pub').read()
            assert record.startswith(f'command="/data/yx-access/{command}",no-pty,no-port-forwarding,no-agent-forwarding,no-X11-forwarding ssh-rsa '.encode())
            assert public == record.split()[2] and record.count(b'\n') == 1
            assert not key.stat().st_mode & 0o077
            result.add(public)
        assert len(result) == 5
        return result


def build(home, idx):
    home.mkdir()
    (home/'board').write_text('zte,zx279133-sr1010\n')
    (home/'mac').write_text(f'02:00:00:00:00:0{idx}\n')
    header, source = tool.split('\n__SOURCE__\n')
    if idx == 2:
        header = header.replace('if command -v base64 >/dev/null; then', 'if false; then')
    header = header.replace('/tmp/sysinfo/board_name', str(home/'board')).replace('/sys/class/net/br-lan/address', str(home/'mac'))
    header = header.replace('/etc/yx-access', str(home/'yx-access')).replace('/var/run/', str(home)+'/').replace('/tmp/yx-', str(home)+'/yx-').replace('/tmp/xiaomi-', str(home)+'/xiaomi-')
    header = header.replace('set -eu', f"""set -eu
id() {{ echo 0; }}
ip() {{ echo 'inet 192.168.{idx}.1/24'; }}
flock() {{ :; }}""", 1)
    assert not any(p in header for p in ('/etc/', '/var/run/', '/sys/', '/tmp/sysinfo'))
    script = home/'tool'
    script.write_text(header+'\n__SOURCE__\n'+source)

    def run(*args, ok=True):
        r = subprocess.run(['sh', script, *args], capture_output=True, timeout=60)
        assert (r.returncode == 0) == ok, (r.returncode, r.stderr[:120])
        if not ok:
            assert not r.stdout
        return r.stdout

    run('--stdout', ok=False)
    run('--init')
    initial, = home.glob('xiaomi-rd08.*')
    assert not initial.stat().st_mode & 0o077
    keys = inspect(initial.read_bytes(), home, idx)
    run('--init', ok=False)
    assert inspect(run('--stdout'), home, idx) == keys
    d = home/'yx-access'
    (d/'wifi-key').write_bytes((d/'key').read_bytes())
    run('--stdout', ok=False)
    (d/'wifi-key').unlink()
    run('--stdout', ok=False)
    (home/'mac').write_text('00:00:00:00:00:00\n')
    run('--stdout', ok=False)
    assert {p.name for p in home.glob('yx-generate.*')} == {'yx-generate.lock'}
    return keys


with tempfile.TemporaryDirectory() as directory:
    base = Path(directory).resolve()
    assert build(base/'a', 1).isdisjoint(build(base/'b', 2))
print('PASS independent identities, restricted public records, payload, reuse and failure cases')
