"""Only isolated fixtures; never contact the routers."""
import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

root = Path(__file__).resolve().parent

with TemporaryDirectory() as tmp:
    base = Path(tmp)
    ap, uplink, local, stale, roam = ['02:00:00:00:00:%02x' % i for i in range(5)]
    def query(data, peer_port='lan1', ok=True, *, fields=False, age=0, extra=(), peer="192.0.2.1", more=""):
        (base/'incoming').write_text(data)
        peers = peer+' lladdr '+ap+' REACHABLE\n'
        peers += ''.join('192.0.2.%d lladdr %s STALE\n' % (i,m) for i,m in enumerate([uplink,local,stale,roam],2))
        (base/'neighbors').write_text(peers+more)
        (base/'bridge').write_text(''.join('%s dev %s used 55/%d master br-lan\n' % row
            for row in [(ap,peer_port,age),(uplink,'lan1',4),(local,'lan2',8),(stale,'lan3',61),(roam,'lan1',9),*extra]))
        args=['-v','fields=1'] if fields else []
        r=subprocess.run(['awk',*args,'-v','ap='+ap,'-v','peer='+peer,'-f',root/'yunxing/merge.awk','incoming','neighbors','bridge'],cwd=base,capture_output=True)
        assert (r.returncode==0)==ok, r.stderr
        if ok and fields: return json.loads(b'{'+r.stdout+b'}')
        if ok: return {d['macaddr']:d for d in json.loads(r.stdout)}
    assert list(query('YX1\nEND\n'))==[local]
    assert not query('YX1\nEND\n','unknown')
    wifi=query('YX1\n'+roam+' wifi5 -63\nEND\n')
    assert len(wifi)==2 and wifi[roam]['signal']==-63 and wifi[roam]['ipaddr']=='192.0.2.5'
    assert roam not in query('YX1\n'+roam+' wifi5 -63\n'+roam+' wifi24 -34\nEND\n')
    assert query('YX1\n'+roam+' bond -\nEND\n')[roam]['kind']=='bond'
    assert local not in query('YX1\n'+local+' wifi5 -42\nEND\n')
    for bad in ['YX1\n','YX1\n'+roam+' wifi5 42\nEND\n','YX1\nEND\nEND\n','YX1\ninvalid bond -\nEND\n']:
        query(bad,ok=False)

    # Run the read-only collection portion with synthetic radio and vendor files.
    src=(root/'xiaomi/snapshot').read_text()
    src=src[src.index('radio=$(iw dev)'):src.index('# Require a separate')]
    src=src.replace('/usr/share/xiaoqiang/xiaoqiang_version','version').replace('/proc/uptime','uptime').replace('/sys/class/net/','net/')
    assert '/usr/' not in src and '/sys/' not in src and '/proc/' not in src
    (base/'version').write_text("""option HARDWARE 'RD08'
option ROM "1.1.123"
option OTHER 'not-public'
""")
    (base/'uptime').write_text('372285.77 733450.08\n')
    for dev in ['w1','w2','w3','w4']:
        (base/'net/br-lan/brif'/dev).mkdir(parents=True)
        (base/'net'/dev).mkdir()
        (base/'net'/dev/'operstate').write_text('down' if dev=='w4' else 'up')
    (base/'radios').write_text(''.join('Interface w%d\ntype AP\nchannel 1 (%d MHz),\n' % r
                                       for r in enumerate([5320,2417,2417,6200,6100],1)))
    def frame():
        stub='set -eu\niw() { cat radios; }\ntimeout() { echo "No information available"; }\n'
        return subprocess.check_output(['sh','-c',stub+src+'echo END\n'],cwd=base,text=True)
    empty=frame()
    assert empty=='YX2 RD08 1.1.123 372285\nBAND wifi5\nBAND wifi24\nBAND wifi24\nEND\n'
    node={'model':'RD08','version':'1.1.123','uptimeSec':372285,'bands':['wifi24','wifi5'],'uplink':'lan1'}
    assert query(empty,fields=True)['node']==node
    assert 'node' not in query('YX1\nEND\n',fields=True)
    report=empty.replace('END\n',roam+' wifi5 -63\nEND\n')
    tagged=report.replace('-63','-63 main')
    assert query(tagged)[roam]['network']=='main'
    assert query(tagged.replace('main','iot'))[roam]['network']=='iot'
    assert 'network' not in query(tagged.replace('END',roam+' wifi5 -63 iot\nEND'))[roam]
    query(tagged.replace('main','invalid'),ok=False)
    assert query(report.replace('wifi5 -63','wired -'))[roam]['kind']=='wired'
    query(report.replace('wifi5 -63','wired - main'),ok=False)
    hints=query(tagged,fields=True,more='192.168.1.4 FAILED\n192.0.2.4 FAILED\n192.0.2.3 lladdr '+local+' REACHABLE\n')
    assert hints['unreachable']==['192.168.1.4']
    assert next(d for d in hints['clients'] if d['macaddr']==local)['reachable']
    stub="""set -eu
iw() { cat radios; }
uci() { cat >/dev/null; printf '%s\n' w2 wifi0 w1 wifi1 w3 wifi0 w4 wifi1; }
timeout() { echo '02:00:00:00:00:04 -55 dBm'; }
"""
    tagged_frame=subprocess.check_output(['sh','-c',stub+src+'echo END\n'],cwd=base,text=True)
    assert 'wifi5 -55 main' in tagged_frame and 'wifi24 -55 main' in tagged_frame and 'wifi24 -55 iot' in tagged_frame
    print('PASS same-band main/IoT, conflicting roles, wired, passive presence')
    assert query(report)==wifi
    assert query(report,fields=True)['node']==node
    assert {d['macaddr']:d for d in query(report,fields=True)['clients']}==wifi
    for opts in [dict(age=60),dict(extra=[(ap,'lan3',1)]),dict(peer_port='wan')]:
        result=query(empty,fields=True,**opts)
        assert 'uplink' not in result['node'] and result['clients']==[]
    raw=(base/'radios').read_text()
    (base/'radios').write_text(raw.replace('channel 1 (5320 MHz),','channel 64 (5320 MHz), width: 160 MHz, center1: 5250 MHz').replace('channel 1 (2417 MHz),','channel 2 (2417 MHz), width: 40 MHz, center1: 2427 MHz'))
    dual=frame()
    radios=[{'band':'wifi24','channel':2,'width':40},{'band':'wifi5','channel':64,'width':160}]
    assert query(dual,fields=True)['node']==dict(node,radios=radios)
    for peer in ('10.0.1.1','172.16.3.1','192.168.33.1'):
        assert query(dual,fields=True,peer=peer)['node']==dict(node,radios=radios,managementIPv4=peer,managementMAC=ap)
    for peer in ('127.0.0.1','172.32.0.1','10.0.0.256','192.168.0.01'):
        assert 'managementIPv4' not in query(dual,fields=True,peer=peer)['node']
    query(dual,fields=True,peer='192.168.0.1/',ok=False)
    assert query(dual.replace('wifi24 2 40','wifi24 1 40',1),fields=True)['node']['radios']==radios[1:]
    for bad in ('wifi24 99 40','wifi24 2 800','wifi24 2 40 injection'):
        query(dual.replace('wifi24 2 40',bad),fields=True,ok=False)
    (base/'radios').write_text(raw)
    print('PASS channel, bandwidth, per-band ambiguity and paired private link')
    (base/'version').unlink()
    (base/'uptime').write_text('0.20 0.00\n')
    assert query(frame(),fields=True)['node']=={'bands':['wifi24','wifi5'],'uptimeSec':0,'uplink':'lan1'}
    for bad in [empty.replace('RD08','bad"field'),empty.replace('1.1.123','!'*4),
                empty.replace('372285','-3'),empty.replace('372285','00'),
                'YX2 RD08 - 1\nEND\n',empty.replace('BAND wifi5','BAND wifi7'),
                'YX1\nBAND wifi24\nEND\n',report.replace('BAND wifi5\n',''),empty+'BAND wifi6\n']:
        query(bad,ok=False,fields=True)
    print('PASS YX1/YX2, vendor fields, idle bands, FDB freshness and ambiguity')
    # Restore at most once and never replace an existing file. Use a public dummy string.
    drop=base/'dropbear'
    drop.mkdir()
    (base/'restore').write_text((root/'xiaomi/restore').read_text().replace('/etc/dropbear',str(drop)).replace('/data/yx-access',str(base)).replace(r'\/data\/yx-access',str(base).replace('/',r'\/')))
    (base/'snapshot').touch(mode=0o700)
    (base/'peer').write_text('test')
    record='command="'+str(base)+'/snapshot",no-pty,no-port-forwarding,no-agent-forwarding,no-X11-forwarding ssh-rsa TEST yx-access\n'
    entry=drop/'authorized_keys'
    marker=drop/'.yx-attempted'
    def restore(ok=True):
        assert (subprocess.run(['sh',base/'restore']).returncode==0)==ok
    # Startup may precede the SSH runtime directory or the paired data mount.
    drop.rmdir()
    restore()
    assert not drop.exists()
    drop.mkdir()
    pair=base/'paired.pub'
    restore()
    assert not marker.exists() and not entry.exists()
    pair.write_text(record)
    (base/'snapshot').chmod(0o600)
    restore()
    assert not marker.exists() and not entry.exists()
    (base/'snapshot').chmod(0o700)
    (base/'peer').write_text('')
    restore()
    assert not marker.exists() and not entry.exists()
    (base/'peer').write_text('test')
    restore()
    assert entry.read_text()==record
    entry.unlink()
    restore()
    assert not entry.exists()
    marker.rmdir()
    entry.write_text('original')
    restore()
    assert entry.read_text()=='original'
    marker.rmdir()
    entry.unlink()
    entry.symlink_to(base/'missing')
    restore()
    assert entry.is_symlink() and marker.is_dir()
    entry.unlink()
    restore()
    assert not entry.exists()
    marker.rmdir()
    # Optional separate lamp identity; invalid or removed records never replace the read key.
    lamps=base/'lights.pub'
    lamp_record=record.replace('/snapshot"', '/lights"').replace(' TEST yx-access',' OTHER yx-lights')
    (base/'lights').touch(mode=0o700)
    pair.write_text(record.rstrip())
    lamps.write_text(lamp_record.rstrip())
    restore()
    assert entry.read_text()==record+lamp_record
    entry.write_text(record)
    restore()
    assert entry.read_text()==record
    marker.rmdir()
    entry.unlink()
    pair.write_text(record)
    lamps.write_text(lamp_record+'extra')
    restore()
    assert entry.read_text()==record
    marker.rmdir()
    entry.unlink()
    lamps.unlink()
    # The next boot has no RAM flag. No dependency on the gateway being up.
    restore()
    assert entry.read_text()==record and marker.is_dir()
    entry.unlink()
    marker.rmdir()
    (base/'paired.pub').write_text(record+'extra')
    restore(False)
    assert marker.is_dir() and not entry.exists()
    marker.rmdir()
    pair.unlink()
    restore()
    assert not entry.exists() and not marker.exists()
    # The fake recovery observes the management state at entry. A real vendor
    # operation can block indefinitely here. Never invoke the real radio helper.
    pending=base/'wifi-pending.json'
    fake=base/'wifi-change'
    events=base/'events'
    fake.write_text("""#!/bin/sh
set -eu
[ "$1" = recover ]
if [ -s authorized_keys ]; then echo ready; else echo missing; fi >> "$(dirname "$0")/events"
exit 1
""")
    fake.chmod(0o700)
    pending.write_text('fixture')
    pair.write_text(record)
    restore()
    assert events.read_text()=='ready\n' and entry.read_text()==record
    restore()
    entry.unlink()
    restore()
    assert not entry.exists() and events.read_text()=='ready\nready\nmissing\n'
    marker.rmdir()
    pair.unlink()
    restore()
    assert not marker.exists() and not entry.exists()
    pair.write_text(record+'invalid')
    restore(False)
    assert not entry.exists() and events.read_text().splitlines()==['ready','ready','missing','missing','missing']
    pending.unlink()
    restore()
    assert len(events.read_text().splitlines())==5
    print('PASS management available before recovery, pending checks preserved, no new authorization after revocation')
print('PASS pairing, duplicate, upstream, stale, malformed, conflict, restore')
