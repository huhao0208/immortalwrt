# Input from ubus uci get and network.interface dump. Emit only validated tokens.
def check($ok; $reason): if $ok then . else error($reason) end;
def validname: type=="string" and test("^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,14}\\z");
def minute: check(type=="string" and test("^([01][0-9]|2[0-3]):[0-5][0-9]\\z");"invalid_time")
 | split(":") | (.[0]|tonumber)*60 + (.[1]|tonumber);
.values as $cfg | $cfg.main as $g
| check($g.enabled=="1" and ($g.lan|validname) and ($g.uplink|type=="array" and length>0 and all(.[];validname));"invalid_policy")
| check(($g.uplink|index($g.lan))==null;"lan_is_uplink")
| ($net[0].interface | map(select(.up==true and .l3_device != null))) as $ifaces
| ([$ifaces[] | select(.interface==$g.lan) | .l3_device][0]) as $lan
| ([$ifaces[] | select(.interface as $n | $g.uplink|index($n)) | .l3_device] | unique) as $wan
| check(($lan|validname) and ($wan|length>0 and all(.[];validname)) and ($wan|index($lan))==null;"interfaces_unavailable")
| ($clock|minute) as $now
| [ $cfg[] | select(.[".type"]=="device" and .enabled!="0")
 | (.mac|ascii_downcase) as $mac
 | check(($mac|test("^[0-9a-f][02468ace](:[0-9a-f]{2}){5}\\z")) and $mac!="00:00:00:00:00:00";"invalid_mac")
 | (.mode // "allow") as $mode
 | check((["allow","pause","schedule"]|index($mode))!=null;"invalid_mode")
 | (if $mode=="schedule" then
      (.start|minute) as $s | (.end|minute) as $e
      | check($s!=$e;"empty_window")
      | if $s<$e then ($now>=$s and $now<$e) else ($now>=$s or $now<$e) end
    else $mode=="pause" end) as $blocked
 | (.upload // "0") as $up | (.download // "0") as $down | (.priority // "0") as $pri
 | check(([$up,$down]|all(.[];test("^(0|[1-9][0-9]{0,3})\\z") and tonumber<=2500));"invalid_rate")
 | check(($pri|test("^[0-7]\\z"));"invalid_priority")
 | check(($up=="0" and $down=="0" and $pri=="0") or (.port|test("^lan[1-4]\\z"));"invalid_port")
 | {mac:$mac, blocked:$blocked, scheduled:($mode=="schedule"), port, upload:($up|tonumber),
    download:($down|tonumber), priority:($pri|tonumber)}
 ] | sort_by(.mac)
 | check(length==(unique_by(.mac)|length);"duplicate_mac")
 | {lan:$lan,wan:$wan,scheduled:any(.[];.scheduled),blocked:[.[]|select(.blocked)|.mac],
    limits:[.[] | (select(.upload>0) | {mac,port,rate:.upload,dir:"ingress",priority:0}),
                   (select(.download>0 or .priority>0) | {mac,port,rate:.download,dir:"egress",priority})]}
 | check((.limits|map(select(.rate>0))|length)<=64;"meter_limit")
 | check((.limits|map(select(.rate==0))|length)<=32;"counter_limit")
