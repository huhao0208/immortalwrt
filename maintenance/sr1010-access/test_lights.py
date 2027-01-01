"""Run both lamp helpers in a private synthetic AP. No network or hardware."""
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic
import json
import subprocess

root = Path(__file__).resolve().parent
actions = ('get', 'status-on', 'status-off', 'ports-on', 'ports-off')
acl = json.loads((root/'yunxing/yx-lights.json').read_text())
assert set(acl) == {'yunxing-node-lights'}
group = acl['yunxing-node-lights']
assert set(group) == {'description', 'write'}
assert group['write'] == {
    'cgi-io': ['exec'],
    'file': {'/usr/libexec/yx-lights '+a: ['exec'] for a in actions},
}

with TemporaryDirectory(prefix='yx-light-check-', dir='/tmp') as directory:
    base = Path(directory)
    tools = base/'bin'
    tools.mkdir()
    # No system ssh, ip, uci, lamp service or hardware utilities on this PATH.
    for binary in ('/usr/bin/awk', '/bin/cat', '/usr/bin/mktemp', '/bin/rm', '/bin/rmdir', '/bin/sleep'):
        (tools/Path(binary).name).symlink_to(binary)

    def put(name, text):
        (base/name).write_text(text+'\n')

    def stub(name, src):
        p = tools/name
        p.write_text('#!/bin/sh\nset -eu\ncd "$SIM"\n'+src+'\n')
        p.chmod(0o700)

    def helper(source, name, replacements):
        s = (root/source).read_text()
        s = s.replace('PATH=/usr/sbin:/usr/bin:/sbin:/bin', 'PATH='+str(tools))
        for old, new in replacements.items():
            assert old in s
            s = s.replace(old, str(base)+new)
        for path in ('/usr/', '/sys/', '/data/', '/etc/', '/var/', '/proc/'):
            assert path not in s, path
        (base/name).write_text(s)

    helper('xiaomi/lights', 'ap', {
        '/data/yx-access': '', '/var/run': '', '/usr/share/xiaoqiang/xiaoqiang_version': '/model',
        '/sys/class/leds/white/brightness': '/white', '/sys/class/leds/orange/brightness': '/orange',
        '/tmp/yx-lamp.': '/yx-lamp.',
    })
    helper('yunxing/yx-lights', 'gateway', {
        '/usr/bin/ssh': '/bin/transport', '/etc/yx-access': '', '/var/run': '',
    })
    put('peer', '192.0.2.2 02:00:00:00:00:01')
    put('lights.pub', 'test indicator only')
    stub('transport', '''
for cmd in "$@"; do :; done
echo "$cmd" >> queries
[ ! -f unreachable ] || exit 255
[ ! -f stalled ] || exec sleep 4
if [ -f malformed ]; then echo 'not a lamp state'; exit; fi
export SSH_ORIGINAL_COMMAND="$cmd" SSH_CONNECTION='192.0.2.2 1000 192.0.2.3 22' SIDE=ap
answer=$(/bin/sh ./ap)
[ ! -f lost_reply ] || exit 255
echo "$answer"
''')
    stub('ip', 'echo "192.0.2.2 lladdr 02:00:00:00:00:01 REACHABLE"')
    stub('flock', '[ ! -f "$SIDE.busy" ]')
    stub('uci', '''
[ "$1" = -q ]; shift
mode=$1
if [ "$1" = -P ] || [ "$1" = -p ]; then store=$2; shift 2; fi
case "$1" in
 get) cat "${2#xiaoqiang.common.}";;
 changes) if [ -e pending ]; then echo staged; fi;;
 set) [ "$mode" = -P ]; echo "${2#xiaoqiang.common.}" >> staged; echo "${2#xiaoqiang.common.}" > "$store/xiaoqiang";;
 commit)
   [ "$mode" = -p ] || exit 0
   read -r pair < "$store/xiaoqiang"
   echo "$pair" >> commits
   echo "${pair#*=}" > "${pair%%=*}"
   ;;
 *) exit 1;;
esac
''')
    stub('ubus', '''
[ "$1 $2" = "-t 2" ]; shift 2
[ ! -f service_down ] || exit 1
if [ "$1 $2" = "list led_service" ]; then echo led_service; exit; fi
[ "$1 $2 $3" = "call led_service led_ctrl" ]
echo "$4" >> events
if [ -e timeout_once ]; then rm timeout_once; exit 124; fi
if [ -e ignored_once ]; then rm ignored_once; exit 0; fi
case "$4" in
 '{"status":"sys_on"}')  echo 1 > white;;
 '{"status":"sys_off"}') echo 0 > white; echo 0 > orange;;
 '{"status":"led_eth_on"}')  echo 0x4 > phy;;
 '{"status":"led_eth_off"}') echo 0x8004 > phy;;
 *) exit 1;;
esac
''')
    stub('usleep', '''
if [ -e pending_after ]; then echo yes > pending; fi
if [ -e external_change ]; then echo 1 > BLUE_LED; echo 1 > white; fi
''')
    stub('timeout', '''
[ "$1 $2 $3 $4 $5" = "1 ssdk_sh debug phy get" ]
[ "$7" = "0x40078077" ]
if [ -e phy_timeout ]; then exit 124; fi
if [ -e "override.$6" ]; then file=override.$6; else file=phy; fi
echo "[Data]:$(cat "$file")"
''')

    def reset():
        for flag in ('ap.busy', 'gateway.busy', 'unreachable', 'lost_reply', 'malformed', 'stalled',
                     'pending', 'service_down', 'timeout_once', 'ignored_once', 'phy_timeout',
                     'override.4', 'pending_after', 'external_change', 'queries', 'staged', 'commits', 'events'):
            (base/flag).unlink(missing_ok=True)
        for item in ('BLUE_LED', 'ETHLED', 'white'):
            put(item, '1')
        for item in ('BLUE_LED_TIMER', 'ETHLED_TIMER', 'orange'):
            put(item, '0')
        put('NETMODE', 'lanapmode')
        put('model', "option HARDWARE 'RD08'")
        put('phy', '0x0004')

    def lines(name):
        p = base/name
        return p.read_text().splitlines() if p.exists() else []

    def run(action, expected):
        n = len(lines('queries'))
        reply = subprocess.run(['/bin/sh', './gateway', action], cwd=base,
                               env={'SIM':directory, 'SIDE':'gateway'}, capture_output=True, timeout=5)
        assert reply.returncode == 0, reply.stderr
        result = json.loads(reply.stdout)
        want = ({'state':'ok', 'status':expected[0], 'ports':expected[1]}
                if isinstance(expected, tuple) else {'state':expected})
        assert result == want, (action, result, want, lines('events'))
        assert lines('queries')[n:] == ([] if (base/'gateway.busy').exists() else ['yx-'+action])
        assert not list(base.glob('yx-lamp.*')), 'leftover staged settings'

    reset()
    for action, state in [('get',(1,1)), ('status-off',(0,1)), ('ports-off',(0,0)),
                          ('status-on',(1,0)), ('ports-on',(1,1)), ('get',(1,1))]:
        run(action, state)
    run('status-on', (1,1))
    run('ports-on', (1,1))
    assert lines('commits') == ['BLUE_LED=0','ETHLED=0','BLUE_LED=1','ETHLED=1']
    assert len(lines('events')) == 4
    print('PASS exact five-action ACL, state transitions, independent toggles, idempotence')

    for issue, action, state in [
        ('gateway.busy','ports-on','busy'), ('ap.busy','status-off','busy'),
        ('pending','ports-off','conflict'), ('service_down','get','unavailable'),
        ('unreachable','get','unavailable'), ('unreachable','status-off','unconfirmed'),
        ('malformed','get','unconfirmed'), ('phy_timeout','get','unconfirmed'),
    ]:
        reset()
        put(issue,'1')
        run(action,state)
        assert not lines('commits') and not lines('events')
    for target, action in [('BLUE_LED_TIMER','status-off'), ('ETHLED_TIMER','ports-off')]:
        reset()
        put(target,'1')
        run(action,'schedule')
        assert not lines('commits') and not lines('events')
    reset()
    put('NETMODE','router')
    run('get','conflict')
    reset()
    put('model',"option HARDWARE 'other'")
    run('get','conflict')
    print('PASS both locks, pending, service down, deadline, malformed, timers and model/mode')

    reset()
    put('white','0')
    run('get','unconfirmed')
    run('status-on','unconfirmed')
    put('orange','1')
    run('get',(1,1))
    put('override.4','0x8004')
    run('get','unconfirmed')
    run('ports-on','unconfirmed')
    assert not lines('commits')
    # Even a no-op for the other lamp would claim both readings were valid.
    for mismatch, hardware in [('override.4','0x8004'), ('white','0')]:
        reset()
        put(mismatch,hardware)
        for action in actions:
            run(action,'unconfirmed')
            assert not lines('staged') and not lines('commits') and not lines('events'), (mismatch,action)
            assert lines('BLUE_LED') == lines('ETHLED') == ['1']
    print('PASS either lamp mismatch blocks reads and all writes, including same-value requests')
    for flag, action, key in [('ignored_once','status-off','BLUE_LED'),
                              ('timeout_once','ports-off','ETHLED')]:
        reset()
        put(flag,'1')
        run(action,'unconfirmed')
        assert lines('commits') == [key+'=0',key+'=1']
        assert len(lines('events')) == 2
        run('get',(1,1))
    for flag in ('pending_after','external_change','lost_reply'):
        reset()
        put(flag,'1')
        run('status-off','unconfirmed')
        assert lines('commits') == ['BLUE_LED=0'] and len(lines('events')) == 1
    print('PASS hardware mismatch, rollback, pending changes, external changes, no replay')

    # Keep the real watchdog logic. Shorten only its delay in the private copy.
    gateway = base/'gateway'
    original = gateway.read_text()
    assert original.count('sleep 16;') == 1
    gateway.write_text(original.replace('sleep 16;', 'sleep 0.25;'))
    for action, state in [('get','unavailable'), ('status-off','unconfirmed')]:
        reset()
        put('stalled','1')
        started = monotonic()
        run(action,state)
        elapsed = monotonic() - started
        assert 0.2 <= elapsed < 2.5, (action,elapsed)
        assert not lines('staged') and not lines('commits') and not lines('events')
    print('PASS stalled reads/writes stop at the shortened deadline with no retry')
