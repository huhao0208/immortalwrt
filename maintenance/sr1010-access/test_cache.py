"""Cold-start, concurrency and timeout fixtures. No network calls or router credentials."""
from pathlib import Path
import concurrent.futures as cf
import json,sys,time,os,subprocess,hashlib,shutil,tempfile
os.umask(0o077)
src=Path(__file__).resolve().parent/'yunxing'
workspace=tempfile.TemporaryDirectory(dir='/tmp', prefix='yx-reboot-')
base=Path(workspace.name)

def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
for file in ('yx-access','merge.awk'):
 print(file,digest(src/file))
def put(name,body,exe=False):
 p=base/name
 p.write_text(body)
 if exe:p.chmod(0o700)
def state(t,mode='ok'):
 put('clock',str(t)+'.0 0\n')
 put('mode',mode+'\n')
def clear():
 if (base/'ram').exists():shutil.rmtree(base/'ram')
 put('calls','')
def count():return len((base/'calls').read_text().splitlines())
def run():
 r=subprocess.run(['/bin/sh',str(base/'yx-access')],capture_output=True,timeout=8,cwd=base)
 if r.returncode!=0:raise RuntimeError((r.returncode,r.stderr))
 data=json.loads(r.stdout)
 if data['state']=='unavailable':
  assert 1<=data['retryIn']<=120
  assert data['clients']==[]
  assert 'node' not in data
  return 'down'
 assert data['state']=='ok'
 assert len(data['clients'])==1
 if 'node' in data:
  node=data['node']
  assert node==dict(model='RD08',version='1.1.123',uptimeSec=node['uptimeSec'],
                    bands=['wifi24','wifi5'],uplink='lan1')
  return (data['age'],data['clients'][0]['kind'],node['uptimeSec'])
 return (data['age'],data['clients'][0]['kind'])
def expect(t,mode,results,calls):
 state(t,mode)
 if len(results)>1:
  with cf.ThreadPoolExecutor(len(results)) as p:
   got=list(p.map(lambda _:run(),results))
 else: got=[run()]
 ok=results==got and calls==count()
 print('PASS' if ok else 'FAIL','t=',t,mode,'n=',len(results),set(got),'requests=',count())
 assert ok
if not (src/'yx-access').read_text().startswith('#!/bin/sh'):sys.exit(3)
s=(src/'yx-access').read_text()
for orig,target in [('/etc/yx-access/',str(base)+'/'),('/proc/uptime',str(base/'clock')),('/var/run/yx-access',str(base/'ram')),('PATH=/usr/sbin:', 'PATH='+str(base)+':/usr/sbin:')]:
 assert orig in s
 s=s.replace(orig,target)
assert '/etc/' not in s and '/var/' not in s and '/proc/' not in s
put('yx-access',s);put('merge.awk',(src/'merge.awk').read_text())
put('peer','192.0.2.1 02:00:00:00:00:01\n')
put('flock',f'''#!{sys.executable}
import fcntl,sys,time
deadline=time.monotonic()+(0 if sys.argv[1]=='-n' else int(sys.argv[2]))
while True:
 try:
  fcntl.flock(int(sys.argv[-1]),fcntl.LOCK_EX|fcntl.LOCK_NB)
  break
 except BlockingIOError:
  if time.monotonic()>deadline:sys.exit(1)
  time.sleep(0.03)
''',True)
put('request',f'''#!/bin/sh
echo 1 >> {base}/calls
mode=$(cat {base}/mode)
case "$mode" in
 notready) exit 1 ;;
 slow) sleep .5 ;;
 stall) exec sleep 12 ;;
 partial) echo YX1;exit 0 ;;
esac
case "$mode" in
 node|reboot)
  seconds=4523
  if [ "$mode" = reboot ]; then seconds=5; fi
  echo "YX2 RD08 1.1.123 $seconds"
  echo BAND wifi24
  echo BAND wifi5 ;;
 *) echo YX1 ;;
esac
case "$mode" in
 roam) echo "02:00:00:00:00:02 wifi24 -43";;
 *) echo "02:00:00:00:00:02 wifi5 -54";;
esac
echo END
''',True)
put('ip',f'''#!/bin/sh
[ "$(cat {base}/mode)" = noarp ] || echo '192.0.2.1 lladdr 02:00:00:00:00:01 REACHABLE'
echo '192.0.2.2 lladdr 02:00:00:00:00:02 STALE'
''',True)
put('bridge',"""#!/bin/sh
echo '02:00:00:00:00:01 dev lan1 used 20/8 master br-lan'
""",True)
clear()
expect(0,'slow',[(0,'wifi5')]*8,1)
expect(59,'roam',[(59,'wifi5')],1)
expect(60,'roam',[(0,'wifi24')],2)
expect(120,'notready',['down']*6,3)
expect(129,'ok',['down'],3)
expect(130,'ok',[(0,'wifi5')]*6,4)
expect(189,'ok',[(59,'wifi5')],4)
clear()
expect(1,'notready',['down'],1)
expect(10,'ok',['down'],1)
expect(11,'notready',['down'],2)
expect(40,'ok',['down'],2)
expect(41,'notready',['down'],3)
expect(100,'ok',['down'],3)
expect(101,'notready',['down'],4)
expect(220,'ok',['down'],4)
expect(221,'notready',['down'],5)
expect(300,'ok',['down'],5)
expect(341,'ok',[(0,'wifi5')]*4,6)
clear()
expect(2,'ok',[(0,'wifi5')],1)
expect(62,'noarp',['down'],2)
expect(182,'ok',[(0,'wifi5')],3)
expect(242,'partial',['down'],4)
expect(362,'ok',[(0,'wifi5')],5)
start=time.monotonic()
expect(422,'stall',['down'],6)
elapsed=time.monotonic()-start
assert 3.5<elapsed<5.5
print('PASS stalled peer elapsed',round(elapsed,2))
expect(542,'ok',[(0,'wifi5')],7)
clear()
expect(5,"ok",[(0,"wifi5")],1)
# Pre-upgrade cache must never be interpreted as a new node response.
put('ram/clients','[]')
put('ram/success','64')
expect(65,'node',[(0,'wifi5',4523)]*4,2)
expect(124,'reboot',[(59,'wifi5',4523)],2)
expect(125,'reboot',[(0,'wifi5',5)],3)
expect(185,'notready',['down'],4)
expect(305,'ok',[(0,'wifi5')],5)
# A healthy, validated configuration read can shorten an outage, but
# unsupported firmware and a busy collector must never clear its backoff.
clear()
expect(10,'notready',['down'],1)
expect(20,'notready',['down'],2)
info=(src/'yx-wifi-info').read_text()
info=info[info.index('result=$(printf'):].replace('/var/run/yx-access',str(base/'ram')).replace('/proc/uptime',str(base/'clock'))
put('info','set -eu\nreply() { echo unavailable; exit 0; }\n'+info)
band=dict(name='test',disabled='0',iotDisabled='1',power='max',width='0',channel='1',channels=[1])
def verify(t,ok=True):
 state(t)
 msg=dict(wifi24=band,wifi5=band) if ok else dict(state='firmware')
 res=subprocess.check_output(['sh',base/'info'],env=dict(PATH=str(base)+':'+os.environ['PATH'],stamp='test',msg=json.dumps(msg)))
 assert json.loads(res)['state']==('ok' if ok else 'firmware')
verify(29)
expect(29,'ok',['down'],2)
verify(30,False)
expect(30,'ok',['down'],2)
import fcntl
with (base/'ram/lock').open('a') as lock:
 fcntl.flock(lock,fcntl.LOCK_EX)
 verify(30)
 assert (base/'ram/failed').exists()
verify(30)
expect(30,'reboot',[(0,'wifi5',5)]*6,3)
clear()
put('mode','ok')
(base/'ram').mkdir()
put('ram/failed','18\n')
expect(27,'ok',['down'],0)
expect(28,'ok',[(0,'wifi5')],1)
workspace.cleanup()
