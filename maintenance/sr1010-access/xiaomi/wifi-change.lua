-- Fixed, single-purpose RD08 settings transaction. Never accept paths or shell fragments.
local n,fs,json,uci=require'nixio',require'nixio.fs',require'cjson',require'uci'
local base='/data/yx-access/'
local pending=base..'wifi-pending.json'
local ram='/tmp/yx-wifi-transaction'
local function clock() return n.sysinfo().uptime end
local function boot() return assert(fs.readfile('/proc/sys/kernel/random/boot_id')) end
local function lock()
 local f=assert(n.open(ram..'.lock','w','600'))
 if not f:lock('tlock') then f:close();return end
 return f
end
local function write(path,t)
 local f=assert(n.open(path..'.new','w','600'))
 local data=json.encode(t)
 assert(f:write(data)==#data and f:sync())
 f:close()
 assert(fs.rename(path..'.new',path))
 if path==pending then os.execute('/bin/sync') end
end
local function read(path)
 if not fs.access(path) then return end
 return json.decode((assert(fs.readfile(path))))
end
local specs={wifi24={'wifi0','@wifi-iface[0]','wl1','iot_2g','wl17'},wifi5={'wifi1','@wifi-iface[1]','wl0','iot_5g','wl16'}}
local keys={disabled={2,'disabled'},name={2,'ssid'},channel={1,'channel'},power={1,'txpwr'}}
local function current()
 local c=uci.cursor()
 assert(not next(c:changes('wireless')))
 assert(c:get('wireless','hostap_mld0','mlo_enable')=='0')
 local out={}
 for b,s in pairs(specs) do
  local function get(i,k) return assert(c:get('wireless',s[i],k)) end
  assert(get(1,'disabled')=='0' and get(1,'bw')=='0' and get(2,'bsd')=='0' and get(2,'hidden')=='0')
  assert(get(2,'ifname')==s[3] and get(4,'ifname')==s[5] and get(2,'encryption')=='psk2')
  for _,i in ipairs({2,4}) do assert(get(i,'network')=='lan' and get(i,'mode')=='ap' and get(i,'device')==s[1]) end
  out[b]={iotDisabled=get(4,'disabled')}
  for k,v in pairs(keys) do out[b][k]=get(v[1],v[2]) end
 end
 return out
end
local function same(a,b)
 if type(b)~='table' then return false end
 for band,row in pairs(a) do
  if type(b[band])~='table' then return false end
  for k,v in pairs(row) do if v~=b[band][k] then return false end end
 end
 return true
end
local function radio(b,row,verify)
 local s=specs[b]
 -- Only target validation needs the legal channel list. State reads have
 -- a shorter remote deadline and must inspect the running interface directly.
 if not verify then
  local f=assert(io.popen('timeout 2 iwinfo '..s[5]..' freqlist'))
  local valid=row.channel=='0' or row.channel=='auto'
  for line in f:lines() do if line:match('%(Channel (%d+)%)$')==row.channel then valid=true end end
  f:close()
  return valid
 end
 local present=fs.access('/sys/class/net/'..s[3])
 if row.disabled=='1' then return not present end
 if not present then return false end
 local d=assert(io.popen('timeout 2 iw dev '..s[3]..' info'))
 local name,channel
 for line in d:lines() do
  name=line:match('^%s*ssid (.*)$') or name
  channel=line:match('^%s*channel (%d+) ') or channel
 end
 d:close()
 return name==row.name and channel and (row.channel=='0' or row.channel=='auto' or row.channel==channel)
end
local function running(t)
 for b,r in pairs(t) do if not radio(b,r,true) then return false end end
 return true
end
local function target(old,want)
 if type(want)~='table' then return end
 local out={}
 for b,row in pairs(old) do
  local w=want[b]
  if type(w)~='table' then return end
  for k in pairs(w) do if not keys[k] then return end end
  for k in pairs(keys) do if type(w[k])~='string' then return end end
  if w.disabled~='0' and w.disabled~='1' then return end
  if w.power~='max' and w.power~='mid' and w.power~='min' then return end
  if #w.name<1 or #w.name>32 or w.name:find('%c') or not w.name:find('%S') then return end
  -- Avoid metacharacters in changed names on older vendor shell-based wireless drivers.
  if w.name~=row.name and w.name:find('[^%w _%.%-\128-\255]') then return end
  if not radio(b,w,false) then return end
  out[b]={name=w.name,channel=w.channel,power=w.power,disabled=w.disabled,iotDisabled=row.iotDisabled}
 end
 if out.wifi24.disabled=='1' and out.wifi5.disabled=='1' then return end
 return out
end
local isolated=base..'wifi-reconcile.json'
local function occupied()
 -- A lock file may outlive its owner. Inspect kernel locks, never unlock it.
 local ino=fs.stat('/var/run/wifi.lock','ino')
 if not ino then return false end
 local locks=fs.readfile('/proc/locks')
 return not locks or locks:find(':'..ino..' ',1,true)~=nil
end
local function commit(old,new)
 local delta=ram..'.delta'
 fs.mkdir(delta,'700')
 local c=uci.cursor('/etc/config',delta)
 assert(same(old,current()))
 for b,s in pairs(specs) do
  for k,v in pairs(keys) do
   if old[b][k]~=new[b][k] then assert(c:set('wireless',s[v[1]],v[2],new[b][k])) end
  end
 end
 assert(same(old,current()))
 assert(not fs.access(isolated) and not occupied())
 assert(c:commit('wireless'))
 assert(same(new,current()))
end
local function detach()
 n.setsid()
 local null=assert(n.open('/dev/null','r+'))
 for _,fd in ipairs({n.stdin,n.stdout,n.stderr}) do n.dup(null,fd) end
end
local function reload()
 -- On RD08 a TERM trap starts a second reload. Never signal the vendor utility.
 return not occupied() and os.execute('/sbin/wifi reload_legacy >/dev/null 2>&1')==0
end
local function finish(p,state)
 write(ram,{id=p.id,state=state})
 assert(fs.unlink(pending))
 os.execute('/bin/sync')
 return {state=state,id=p.id}
end
-- No inference from an absent flag, reboot or an unobservable power change.
local function unchangedRadio(p)
 if p.boot~=boot() or p.notStarted~=true then return false end
 for b,r in pairs(p.old) do
  if r.power~=p.new[b].power or r.channel~=p.new[b].channel then return false end
 end
 return running(p.old)
end
local function restore(p,manual)
 if occupied() then return {state='recovery_locked'} end
 local now=current()
 if not same(p.old,now) then
  if not same(p.new,now) then return {state='conflict'} end
  local skip=unchangedRadio(p)
  commit(p.new,p.old)
  if not skip and not reload() then return {state='unconfirmed'} end
 elseif manual and not running(p.old) then
  if not same(p.old,current()) or not reload() then return {state='unconfirmed'} end
 end
 if not running(p.old) or not same(p.old,current()) then return {state='unconfirmed'} end
 if occupied() then return {state='recovery_locked'} end
 return finish(p,'restored')
end
local function expired(p) return p.boot~=boot() or clock()>=p.untilTime end
local function run(op,arg)
 if fs.access(isolated) then return {state='reconcile'} end
 local p=read(pending)
 if p then
  if op=='recover' then
   if expired(p) or p.failed then return restore(p) end
   return {state='waiting'}
  end
  if op=='apply' or op=='check' then return {state='busy'} end
  if op=='status' then
   if occupied() then return {state='recovery_locked',id=p.id} end
   local saved=current()
   if not same(p.new,saved) and not same(p.old,saved) then return {state='reconcile',id=p.id} end
   local ready=p.loaded and not p.failed and not expired(p) and same(p.new,saved) and running(p.new) and same(p.new,current())
   if occupied() then return {state='recovery_locked',id=p.id} end
   if expired(p) or p.failed then return {state='recovery',id=p.id} end
   return {state=ready and 'ready' or 'waiting',id=p.id,left=math.max(0,p.untilTime-clock())}
  end
  if arg.id~=p.id then return {state='conflict'} end
  if op=='revert' then
   if occupied() then return {state='recovery_locked'} end
   local child=n.fork()
   if not child then return {state='unconfirmed'} end
   if child==0 then
    detach()
    for i=1,10 do
     local f=lock()
     if f then
      local live=read(pending)
      if not fs.access(isolated) and live and live.id==p.id then restore(live,true) end
      f:close()
      os.exit(0)
     end
     n.nanosleep(1)
    end
    os.exit(1)
   end
   return {state='waiting',id=p.id}
  end
  if op=='keep' and p.loaded and not p.failed and not occupied() and not expired(p)
    and same(p.new,current()) and running(p.new) and same(p.new,current())
    and not occupied() and not expired(p) then return finish(p,'kept') end
  return {state='unconfirmed'}
 end
 if occupied() then return {state='radio_busy'} end
 if op=='status' then
  local saved=current()
  if not running(saved) or not same(saved,current()) then return {state='mismatch'} end
  if occupied() then return {state='radio_busy'} end
  return read(ram) or {state='idle'}
 end
 if op~='apply' and op~='check' then return {state='idle'} end
 local old=current()
 if not same(old,arg.base) then return {state='conflict'} end
 if not running(old) then return {state='unsupported'} end
 local new=target(old,arg.want)
 if not new then return {state='invalid'} end
 if same(old,new) then return {state='unchanged'} end
 if op=='check' then return {state='checked'} end
 if arg.confirm~='wireless-reload' then return {state='invalid'} end
 p={old=old,new=new,boot=boot(),untilTime=clock()+180,id=assert(fs.readfile('/proc/sys/kernel/random/uuid')):gsub('%s','')}
 write(pending,p)
 local pid=n.fork()
 if not pid then return finish(p,'failed') end
 if pid==0 then
  detach()
  -- The worker and rollback timer survive browser and management link loss.
  local worker=n.fork()
  if worker==0 then
   local f
   for i=1,10 do f=lock();if f then break end;n.nanosleep(1) end
   if not f then os.exit(1) end
   local live=read(pending)
   if not live or live.id~=p.id or expired(p) then os.exit(1) end
   local started=false
   local ok=pcall(function()
    assert(not fs.access(isolated) and not occupied())
    commit(p.old,p.new)
    assert(not occupied() and not expired(p))
    started=true
    assert(reload())
   end)
   p.notStarted=not started;p.loaded=ok;p.failed=not ok;write(pending,p)
   f:close()
   os.exit(0)
  end
  if not worker then p.failed=true;write(pending,p) end
  for i=1,220 do
   n.nanosleep(1)
   local live=read(pending)
   if not live or live.id~=p.id then os.exit(0) end
   if expired(live) or live.failed then
    local f=lock()
    if f then
     local last=read(pending)
     if not fs.access(isolated) and last and last.id==p.id then pcall(restore,last) end
     f:close()
     os.exit(0)
    end
   end
  end
  os.exit(1)
 end
 return {state='waiting',id=p.id,left=180}
end
local function main()
 local f=lock()
 if not f then return {state='busy'} end
 local op=arg[1]
 local data=op=='recover' and {} or json.decode(n.bin.b64decode(arg[2]))
 local reply=run(op,data)
 f:close()
 return reply
end
local ok,result=pcall(main)
print(json.encode(ok and result or {state='unconfirmed'}))
