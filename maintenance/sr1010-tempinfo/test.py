"""Check installation and the actual helper in a disposable directory, without SSH."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

source = Path(__file__).with_name('install.sh').read_text()
with TemporaryDirectory() as folder:
    root = Path(folder)
    executable = root / 'tempinfo'
    script = (source.replace('/sbin/', folder + '/')
              .replace('/tmp/sysinfo/board_name', folder + '/board')
              .replace('/sys/class/thermal/thermal_zone0', folder))
    assert '/sbin/' not in script

    def install(ok, rpc='"$dst"'):
        stubs = 'id(){ echo 0; }\njsonfilter(){ cat; }\nubus(){ ' + rpc + '; }\n'
        result = run(['sh'], input=stubs + script, text=True, capture_output=True)
        assert (result.returncode == 0) == ok, result.stderr
        assert not list(root.glob('.sr1010-tempinfo.*'))

    (root / 'board').write_text('other\n')
    install(False)
    (root / 'board').write_text('zte,zx279133-sr1010\n')
    install(False)
    (root / 'type').write_text('other\n')
    (root / 'temp').write_text('69163\n')
    install(False)
    (root / 'type').write_text('soc-thermal\n')
    install(False, "echo '?'")
    assert not executable.exists()
    executable.symlink_to(root / 'missing')
    install(False)
    assert executable.is_symlink()
    executable.unlink()
    install(True)
    original = executable.read_bytes()
    install(False)
    assert original == executable.read_bytes()

    for raw, expected in [('69163', '69.2°C'), ('69334', '69.3°C'), ('69505', '69.5°C'),
                          ('0', '0.0°C'), ('150000', '150.0°C'), ('-40000', '-40.0°C'),
                          ('-650', '-0.7°C'), ('-9', '0.0°C'), ('150001', ''), ('-40001', ''),
                          ('', ''), ('0x80', ''), ('bad', ''), ('10000000000000', '')]:
        (root / 'temp').write_text(raw + '\n')
        result = run([str(executable)], text=True, capture_output=True)
        assert result.stdout == expected and (result.returncode == 0) == bool(expected), raw
    print('Passed 7 installation and 14 temperature checks')
