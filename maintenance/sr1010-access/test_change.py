"""Build a disposable Lua transaction fixture using the device's UCI implementation.
Only the generated script (no live configuration or radio commands) runs in a test directory.
"""
from pathlib import Path
import json, base64
def fixture(path,root=Path(__file__).parent):
    import re
    assert re.fullmatch('/tmp/yxcase[.][0-9A-Za-z]{6}',path)
    s=(root/'xiaomi/wifi-change.lua').read_text()
    s=s.replace('/data/yx-access/',path+'/').replace('/tmp/yx-wifi-transaction',path+'/ram').replace('/etc/config',path+'/conf').replace('uci.cursor()',f"uci.cursor('{path}/conf','{path}/stage')").replace('/bin/sync','true').replace('clock()+180','clock()+5').replace('for i=1,220','for i=1,9')
    s=s[:s.index('local function radio')]+"""local function radio(b,row,verify)
 return row.channel=='6' or row.channel=='36' or row.channel=='1'
end
"""+s[s.index('local function running'):]
    s=s[:s.index('local function occupied()')]+"local function occupied() return fs.access(base..'occupied') end\n"+s[s.index('local function commit(old,new)'):]
    s=s.replace("os.execute('/sbin/wifi reload_legacy >/dev/null 2>&1')==0","not fs.access(base..'fail')")
    assert all(t not in s for t in ['/etc/', '/data/', '/sbin/', 'iwinfo','io.popen','/sys/class','network reload'])
    cfg=""
    old={}
    for i,b in enumerate(['wifi24','wifi5']):
        row=dict(disabled='0',channel=['1','36'][i],power='max',name='Test'+str(i),iotDisabled='0')
        old[b]=row
        cfg+=f"""config wifi-device 'wifi{i}'
 option disabled '0'
 option bw '0'
 option channel '{row["channel"]}'
 option txpwr 'max'
config wifi-iface
 option device 'wifi{i}'
 option network 'lan'
 option mode 'ap'
 option ifname 'wl{1-i}'
 option ssid 'Test{i}'
 option disabled '0'
 option bsd '0'
 option hidden '0'
 option encryption 'psk2'
"""
    for i,b in enumerate(['iot_2g','iot_5g']):
        cfg+=f"""config wifi-iface '{b}'
 option device 'wifi{i}'
 option network 'lan'
 option mode 'ap'
 option ifname 'wl{17-i}'
 option disabled '0'
"""
    cfg+="config wifi-mld 'hostap_mld0'\n option mlo_enable '0'\n"
    return s.encode(),cfg.encode(),old

def lock_race_fixture(path):
    code,cfg,old=fixture(path)
    needle=b" assert(not fs.access(isolated) and not occupied())\n assert(c:commit('wireless'))"
    assert code.count(needle)==1
    return code.replace(needle,b" local marker=assert(io.open(base..'occupied','w')); marker:close()\n"+needle),cfg,old

def consistency_fixture(path):
    code, cfg, rows = fixture(path)
    code = code.replace(b" return row.channel=='6'", b""" if verify and fs.access(base..'mismatch') then return false end
 if verify and fs.access(base..'race') then
  local f=assert(io.open(base..'occupied','w'));f:close()
 end
 return row.channel=='6'""")
    code = code.replace(b" return not occupied() and not fs.access(base..'fail')", b""" if occupied() then return false end
 local f=assert(io.open(base..'reloads','a'));f:write('1');f:close()
 return not fs.access(base..'fail')""")
    assert b"base..'reloads'" in code and b"base..'mismatch'" in code
    return code,cfg,rows
