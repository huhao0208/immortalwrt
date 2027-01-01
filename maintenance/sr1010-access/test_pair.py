"""Build an isolated test fixture for the target's shell, jq and flock. Never use a live identity."""
from pathlib import Path
import re
def mock(root, directory):
 assert re.fullmatch(r'/tmp/yx-qa[.][0-9A-Za-z]{6}',directory)
 s=(root/'yunxing/yx-pair').read_text()
 start=s.index('match_peer()')
 end=s.index('probe wifi-key')
 s=s[:start]+"""match_peer() { test ! -f mismatch; }
match_peer || reply neighbor
probe() {
 [ ! -e reject ] || reply unavailable
 echo '{"wifi24":{"channels":[1]},"wifi5":{"channels":[36]},"state":"idle"}' >"$tmp/reply"
}
"""+s[end:]
 s=s.replace('/etc/yx-access',directory+'/fixtures').replace('/var/run/',directory+'/').replace('localip=$(ip -4 addr show dev br-lan','localip=$(echo "inet 192.168.42.1/24"')
 assert all(t not in s for t in ['/etc/','/var/run','ssh ','ip -4','root@'])
 return s.encode()
def exercise(run,directory):
 import json,base64
 message='YX1|192.168.42.2|02:00:00:00:00:04|AAAAB3NzaC1yc2E'+'a'*357
 def call(op,body):
  data=base64.b64encode(body.encode()).decode()
  return json.loads(run('sh '+directory+'/mock '+op+' '+data))
 def f(cmd):return run('cd '+directory+'/fixtures && '+cmd)
 assert call('prepare',message)['state']=='invalid'
 f('touch first-pair')
 first=call('prepare',message)
 assert first['state']=='checked'
 f('test ! -e active && test ! -e previous')
 assert call('confirm',first['id'])['state']=='paired'
 f('test -s active && test ! -e previous && test ! -e first-pair')
 assert call('confirm',first['id'])['state']=='expired'
 assert call('prepare',message)['state']=='same'
 f("mv active first-result; echo '192.168.42.4 ssh-rsa demo' >known_hosts")
 assert call('prepare','bad')['state']=='invalid'
 assert call('prepare',message.replace('42.2','43.2'))['state']=='address'
 for flag,reason in [('pending-check','pending'),('mismatch','neighbor'),('reject','unavailable')]:
  f('touch '+flag)
  assert call('prepare',message)['state']==reason
  f('rm '+flag)
 a=call('prepare',message)
 assert a['state']=='checked' and len(a['fp'])==64
 assert call('confirm','other')['state']=='expired'
 f('echo drift >> known_hosts')
 assert call('confirm',a['id'])['state']=='expired'
 f('test ! -e active')
 token=call('prepare',message)['id']
 f('echo changed >> ../yx-enroll/host')
 assert call('confirm',token)['state']=='expired'
 f('test ! -e active')
 b=call('prepare',message)
 assert call('confirm',b['id'])['state']=='paired'
 f('cmp -s previous known_hosts')
 assert call('confirm',b['id'])['state']=='expired'
 assert call('prepare',message)['state']=='same'
 print('PASS validation, pending, neighbor, identity, workflow, changed baseline, replay')

if __name__ == '__main__':
 import secrets, subprocess, shutil
 directory='/tmp/yx-qa.'+secrets.token_hex(3)
 tmp=Path(directory)
 tmp.mkdir(mode=0o700)
 try:
  (tmp/'fixtures').mkdir()
  script=mock(Path(__file__).parent,directory).decode()
  script=script.replace('set -eu','set -eu\nflock() { :; }')
  script=script.replace('cat /proc/sys/kernel/random/uuid', 'echo 12345678-1234-1234-1234-123456789abc')
  script=script.replace('/proc/uptime',directory+'/clock')
  (tmp/'clock').write_text('100.0 0\n')
  (tmp/'mock').write_text(script)
  exercise(lambda cmd:subprocess.check_output(['sh','-c',cmd]),directory)
 finally:
  shutil.rmtree(tmp)
