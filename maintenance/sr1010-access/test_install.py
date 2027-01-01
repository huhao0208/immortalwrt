"""Exercise the installer in a private fake filesystem. No keys or device access."""
from pathlib import Path
import subprocess,tempfile
root=Path(__file__).resolve().parent
src=(root/'install-xiaomi.sh.in').read_text()
for case in ['cancel','exists','fail','success','check']:
 with tempfile.TemporaryDirectory() as folder:
  home=Path(folder)
  for name in ['files','drop','data']: (home/name).mkdir()
  for name in ['paired','wifi','change','view','lights']:
   (home/'files'/(name+'.pub')).write_text('fixture '+name+'\n')
  (home/'files'/'restore').write_text('#!/bin/sh\nmkdir "$k/.yx-attempted"\n'+('exit 1' if case=='fail' else 'cp "$t/expected" "$k/authorized_keys"'))
  for name in ['snapshot','lights','wifi-info','wifi-view','wifi-change']:
   (home/'files'/name).write_text('fixture')
  (home/'cron').write_text('prior\n')
  if case=='exists': (home/'drop/authorized_keys').write_text('unrelated')
  script="""set -eu
fail() { echo "$1" >&2; exit 1; }
t=$PWD; d=$t/data/ap; k=$t/drop; c=$t/cron;export t k
crontab() { cp "$1" "$c"; }
cd files
addr=192.0.2.2;bridge=02:00:00:00:00:01;pub=fixture;fp=sample
"""+src[src.index('receipt()'):src.index("echo '将授权")]+src[src.index('cat paired.pub'):src.index('__PAYLOAD__\n',src.index('exit 0\n__PAYLOAD__'))]
  script=script.replace('@CRON@','test task').replace(' </dev/tty','').replace('rm -rf "$t"',':')
  assert '/etc/' not in script and '/dev/' not in script.replace('/dev/null','')
  result=subprocess.run(['sh','-c',script,'fixture']+(['--check'] if case=='check' else []),cwd=home,input=b'NO\n' if case=='cancel' else b'YES\n',capture_output=True)
  assert (result.returncode==0)==(case in ('success','check')),case
  assert (b'YX1|192.0.2.2|02:00:00:00:00:01|fixture' in result.stdout)==(case=='success')
  assert (home/'data/ap').exists()==(case=='success'),case
  assert ('test task' in (home/'cron').read_text())==(case=='success'),case
  assert (home/'drop/authorized_keys').exists()==(case in ('exists','success')),case
  if case=='exists':assert (home/'drop/authorized_keys').read_text()=='unrelated'
  print('PASS',case)
