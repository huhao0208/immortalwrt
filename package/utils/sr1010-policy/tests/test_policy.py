"""Offline tests. The command harness runs in a private directory without net tools."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

FILES = Path(__file__).resolve().parents[1] / 'files'
MAC = '02:00:00:00:00:01'
NET = {'interface': [
    {'interface': 'lan', 'up': True, 'l3_device': 'br-lan'},
    {'interface': 'wan', 'up': True, 'l3_device': 'pppoe-wan'},
    {'interface': 'wan6', 'up': True, 'l3_device': 'pppoe-wan'}]}


class Policy(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.rule = {'.type': 'device', 'mac': MAC, 'mode': 'pause'}
        self.config = {'values': {'main': {'enabled': '1', 'lan': 'lan',
                                          'uplink': ['wan', 'wan6']}, 'kid': self.rule}}
        (self.root/'network').write_text(json.dumps(NET))
        (self.root/'sys/br-lan/brif/lan2').mkdir(parents=True)
        (self.root/'sys/br-lan/address').write_text('02:00:00:00:00:02\n')
        app = (FILES/'apply').read_text().replace('/usr/libexec/srpolicy', str(FILES))
        app = app.replace('/sys/module/zx279133_rtl8372n/parameters/downlink_qos',str(self.root/'downlink'))
        app = app.replace('/var/run/srpolicy', str(self.root/'run')).replace('/sys/class/net', str(self.root/'sys'))
        (self.root/'apply').write_text(app)
        for cmd in ('ubus', 'nft', 'tc', 'conntrack', 'ip', 'flock'):
            p = self.root/cmd
            p.write_text(MOCK)
            p.chmod(0o700)

    def plan(self, clock='10:00', ok=True):
        p = subprocess.run(['jq', '-e', '--arg', 'clock', clock, '--slurpfile', 'net',
                            str(self.root/'network'), '-f', str(FILES/'plan.jq')],
                           input=json.dumps(self.config), capture_output=True, text=True)
        self.assertEqual(p.returncode == 0, ok, p.stderr)
        return json.loads(p.stdout) if ok else None

    def apply(self, mode='sync', ok=True, **env):
        (self.root/'cfg').write_text(json.dumps(self.config))
        p = subprocess.run(['/bin/sh', 'apply', mode], cwd=self.root,
                           env=dict(env, PATH=str(self.root)+':/usr/bin:/bin'),
                           capture_output=True, text=True)
        self.assertEqual(p.returncode == 0, ok, p.stderr)
        return json.loads((self.root/'run/status.json').read_text())

    def test_fresh_install_disabled(self):
        flags = [s.split() for s in (FILES/'config').read_text().splitlines()
                 if s.strip().startswith('option enabled')]
        self.assertEqual(flags, [['option', 'enabled', "'0'"]])
        init = (FILES/'init').read_text().replace('/usr/libexec/srpolicy/apply','/bin/sh ./apply')
        (self.root/'init').write_text(init)
        subprocess.run(['/bin/sh','-ec','uci() { echo 0; }; . ./init; start_service'],
                       cwd=self.root,env={'PATH':str(self.root)+':/usr/bin:/bin'},check=True)
        state = json.loads((self.root/'run/status.json').read_text())
        self.assertEqual(state['state'],'disabled')
        self.assertFalse(state['download_supported'])
        self.assertFalse((self.root/'run/active').exists())
        self.assertEqual((self.root/'log').read_text().splitlines(),['flock -w 10 9'])

    def test_windows(self):
        self.rule.update(mode='schedule', start='22:30', end='07:00')
        for t, blocked in [('22:29', False), ('22:30', True), ('00:00', True),
                           ('06:59', True), ('07:00', False)]:
            self.assertEqual(bool(self.plan(t)['blocked']), blocked)
        self.rule.update(start='08:00', end='09:00')
        self.assertEqual(self.plan('08:00')['blocked'], [MAC])
        self.assertFalse(self.plan('09:00')['blocked'])

    def test_reject(self):
        for change in [dict(mac='01:00:00:00:00:01'),dict(mac=MAC+'\n'),
                       dict(upload='5',port='lan2;'),dict(upload='2501',port='lan1'),
                       dict(mode='schedule',start='08:00',end='08:00'), dict(download='1')]:
            self.config['values']['kid'] = dict(self.rule, **change)
            self.plan(ok=False)
        self.config['values']['kid'] = self.rule
        self.config['values']['dup'] = self.rule
        self.plan(ok=False)

    def test_pause_and_cleanup(self):
        self.assertEqual(self.apply()['state'],'applied')
        rules = (self.root/'rules').read_text()
        self.assertIn('forward priority -5',rules)
        self.assertIn('oifname { "pppoe-wan" }',rules)
        self.assertIn(MAC,rules)
        self.assertIn('ff00::/8 return',rules)
        self.apply('tick')
        log = (self.root/'log').read_text()
        self.assertEqual(log.count('conntrack -D'),1)
        self.assertIn('-s 192.0.2.2 -d 203.0.113.1 --sport 125 --dport 443',log)
        self.assertNotIn('-F',log)
        self.assertEqual(self.apply('clear')['state'],'disabled')
        self.assertNotIn('hook forward',(self.root/'rules').read_text())
        self.assertEqual(self.apply('tick')['state'],'disabled')

    def test_missing_neighbor(self):
        self.assertEqual(self.apply(NO_NEIGH='1')['state'],'partial')
        self.assertNotIn('conntrack -D',(self.root/'log').read_text())

    def test_hardware(self):
        self.rule.update(mode='allow', port='lan2', upload='25')
        self.apply()
        self.apply()
        self.apply('clear')
        log = (self.root/'log').read_text()
        self.assertEqual(log.count('tc filter add'),1)
        self.assertIn('flower skip_sw src_mac '+MAC,log)
        self.assertIn('police rate 25mbit',log)
        self.assertEqual(log.count('tc filter del'),1)
        self.assertNotIn('qdisc del',log)

    def test_rejected_or_unverified(self):
        self.rule.update(mode='allow', port='lan2', upload='25')
        self.assertEqual(self.apply(ok=False,REJECT='1')['reason'],'hardware_rejected')
        self.assertEqual(self.apply(ok=False,SOFT='1')['reason'],'offload_unconfirmed')
        self.assertFalse((self.root/'meter').exists())

    def test_recovery(self):
        self.assertEqual(self.apply(NO_NEIGH='1')['state'],'partial')
        self.assertEqual(self.apply()['state'],'applied')
        self.rule.update(mode='allow')
        self.apply()
        self.assertNotIn('hook forward',(self.root/'rules').read_text())
        self.assertEqual((self.root/'log').read_text().count('conntrack -D'),1)

    def test_ipv6(self):
        self.apply(V6='1')
        log = (self.root/'log').read_text()
        self.assertIn('conntrack -D -f ipv6 -p udp -s 2001:db8::2 -d 2001:db8:1::1',log)
        self.assertEqual(log.count('conntrack -D'),1)

    def test_wrong_port(self):
        self.rule.update(mode='allow',port='lan4',upload='25')
        self.assertEqual(self.apply(ok=False)['reason'],'wrong_lan_port')
        self.assertNotIn('tc filter add',(self.root/'log').read_text())

    def test_network_failure(self):
        self.apply()
        before=(self.root/'rules').read_text()
        (self.root/'network').write_text('{"interface":[]}')
        self.assertEqual(self.apply(ok=False)['state'],'error')
        self.assertEqual(before,(self.root/'rules').read_text())

    def test_unpatched(self):
        self.rule.update(mode='allow', port='lan2', download='100')
        r=self.apply(ok=False)
        self.assertEqual(r['reason'],'downlink_driver_unavailable')
        self.assertFalse(r['download_supported'])
        self.assertNotIn('tc filter add',(self.root/'log').read_text())

    def test_both_directions(self):
        (self.root/'downlink').write_text('Y\n')
        self.rule.update(mode='allow',port='lan2',upload='25',download='100',priority='6')
        result=self.apply()
        self.assertTrue(result['download_supported'])
        self.assertFalse(result['npu_native'])
        self.apply()
        self.rule.update(download='0',priority='0')
        self.apply()
        self.assertTrue((self.root/'meter').exists())
        self.assertFalse((self.root/'downmeter').exists())
        log=(self.root/'log').read_text()
        self.assertEqual(log.count('tc filter add'),2)
        self.assertIn('egress protocol all pref 47001 handle 147001 flower skip_sw src_mac 02:00:00:00:00:02 dst_mac '+MAC,log)
        self.assertIn('action skbedit priority 0:6 pipe action police rate 100mbit',log)
        self.assertEqual(log.count('tc filter del'),1)
        self.apply('clear')

    def test_priority_only(self):
        (self.root/'downlink').write_text('Y\n')
        self.rule.update(mode='allow',port='lan2',priority='3')
        self.apply()
        log=(self.root/'log').read_text()
        self.assertIn('skbedit priority 0:3',log)
        self.assertNotIn('action police',log)
        self.apply('clear')
        self.assertFalse((self.root/'downmeter').exists())

    def test_reject_unsupported_priority(self):
        self.rule.update(port='lan2',priority='8')
        self.plan(ok=False)
        self.rule.update(priority='0',download='2501')
        self.plan(ok=False)

    def test_no_fallback(self):
        (self.root/'downlink').write_text('Y\n')
        self.rule.update(mode='allow',port='lan2',download='50')
        self.assertEqual(self.apply(ok=False,SOFT='1')['reason'],'offload_unconfirmed')
        self.assertFalse((self.root/'downmeter').exists())
        self.assertNotIn('qdisc del',(self.root/'log').read_text())

    def test_conflict(self):
        self.rule.update(mode='allow', port='lan2', upload='25')
        (self.root/'meter').write_text('[{"kind":"other"}]')
        self.assertEqual(self.apply(ok=False)['reason'],'tc_conflict')
        self.apply('clear')
        self.assertNotIn('tc filter del',(self.root/'log').read_text())


MOCK = r'''#!/bin/sh
cmd=${0##*/}
echo "$cmd $*" >>log
case "$cmd $*" in
 "flock "*) ;;
 "ubus call uci get "*) cat cfg;;
 "ubus call network.interface dump") cat network;;
 "nft -f "*) cp "$2" rules;;
 "nft list "*) test -f rules;;
 "ip neigh "*) if [ -n "$V6" ]; then echo '2001:db8::2 lladdr 02:00:00:00:00:01 REACHABLE'; elif [ -z "$NO_NEIGH" ]; then echo '192.0.2.2 lladdr 02:00:00:00:00:01 REACHABLE'; fi;;
 "ip route get 203.0.113.1 "*|"ip route get 2001:db8:1::1 "*) echo '203.0.113.1 dev pppoe-wan';;
 "ip route get "*) echo '198.51.100.1 dev br-guest';;
 "conntrack -L "*)
 if [ -n "$V6" ]; then
 echo 'udp 17 src=2001:db8::2 dst=2001:db8:1::1 sport=125 dport=443 src=2001:db8:1::1 dst=2001:db8::2 sport=443 dport=125 [OFFLOAD]'
 exit
 fi
 for dst in 203.0.113.1 198.51.100.1; do
 echo "tcp 6 ESTABLISHED src=192.0.2.2 dst=$dst sport=125 dport=443 src=$dst dst=192.0.2.2 sport=443 dport=125 [HW_OFFLOAD]"
 done;;
 "conntrack -D "*) ;;
 "tc qdisc show "*) echo 'qdisc clsact ffff:';;
 "tc -j filter show "*" egress "*) if [ -f downmeter ]; then cat downmeter; else echo '[]'; fi;;
 "tc -j filter show "*) if [ -f meter ]; then cat meter; else echo '[]'; fi;;
 "tc filter add "*)
 [ -z "$REJECT" ] || exit 2
 hw=true; [ -z "$SOFT" ] || hw=false
 if [ "$5" = egress ]; then
 echo '[{"kind":"flower","options":{"handle":'${11}',"keys":{"src_mac":"02:00:00:00:00:02","dst_mac":"02:00:00:00:00:01"},"skip_sw":true,"in_hw":'$hw'}}]' >downmeter
 exit
 fi
 echo '[{"kind":"flower","options":{"handle":147000,"keys":{"src_mac":"02:00:00:00:00:01","dst_mac":"02:00:00:00:00:02"},"skip_sw":true,"in_hw":'$hw'}}]' >meter;;
 "tc filter del "*" egress "*) rm downmeter;;
 "tc filter del "*) rm meter;;
 *) echo "unexpected $cmd $*" >&2; exit 99;;
esac
'''

if __name__ == '__main__':
    unittest.main()
