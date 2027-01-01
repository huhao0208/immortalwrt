#!/bin/sh
# Run the assembled tool on the owner’s Yunxing only. Never archive the identity directory.
set -eu
umask 077
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH LC_ALL=C
unset SSH_AUTH_SOCK DISPLAY
fail() { echo "$1" >&2; exit 1; }
mode=${1:-generate}
[ "$#" -le 1 ] || fail '不接受路径参数'
case "$mode" in generate|--init|--stdout) ;; *) fail '仅支持无参数、--init 或 --stdout';; esac
[ "$(id -u)" = 0 ] && [ "$(cat /tmp/sysinfo/board_name)" = zte,zx279133-sr1010 ] || fail '仅限云星 SR1010 管理员'
for cmd in awk sed grep tar gzip sha256sum ip mktemp flock cmp; do
 command -v "$cmd" >/dev/null || fail "缺少 $cmd"
done
# Some ImmortalWrt images ship the OpenSSL CLI without a base64 applet.
if command -v base64 >/dev/null; then
 decode() { base64 -d; }
 encode() { base64; }
elif command -v openssl >/dev/null; then
 decode() { openssl base64 -d; }
 encode() { openssl base64; }
else
 fail '需要 base64 或 openssl'
fi
# ImmortalWrt may link ssh-keygen to Dropbear. It cannot read OpenSSH PEM identities.
backend=openssh
if ! command -v ssh-keygen >/dev/null || ssh-keygen '-?' </dev/null 2>&1 | grep -q 'Type of key to generate'; then
 command -v openssl >/dev/null && command -v lua >/dev/null || fail '需要 OpenSSH ssh-keygen 或 OpenSSL 与 Lua'
 backend=openssl
fi
d=/etc/yx-access
[ ! -L "$d" ] || fail '身份目录异常'
exec 8>/var/run/yx-generate.lock
flock -n 8 || fail '正在生成，请稍后重试'
tmp=$(mktemp -d /tmp/yx-generate.XXXXXX)
trap 'rm -rf "$tmp"' EXIT
trap 'exit 1' HUP INT TERM
sed '1,/^__SOURCE__$/d' "$0" | decode > "$tmp/source"
[ "$(sha256sum "$tmp/source" | cut -d' ' -f1)" = '292ea6314e9aa9f37defeae9978255bbf6a63d268cd8139ff426686c25fbcb91' ] || fail '工具内容损坏'
tar -xzf "$tmp/source" -C "$tmp"
ip4=$(ip -4 addr show dev br-lan | awk '$1=="inet" && $2~/\/24$/ {sub(/\/.*/,"",$2);print $2}')
mac=$(cat /sys/class/net/br-lan/address)
printf '%s\n' "$ip4" | awk -F. 'NF==4 && $1==192 && $2==168 && $3~/^[0-9]+$/ && $3<256 && $4~/^[0-9]+$/ && $4>0 && $4<255 {ok=1} END{exit !(ok && NR==1)}' || fail '需要唯一的 192.168.x.x/24 管理地址'
[ "$mac" != 00:00:00:00:00:00 ] && [ "${#mac}" = 17 ] && printf '%s\n' "$mac" | grep -Eq '^[0-9a-f][02468ace](:[0-9a-f]{2}){5}$' || fail '网桥地址异常'
printf '%s %s\n' "$ip4" "$mac" > "$tmp/files/peer"
keys='key lights-key wifi-key view-key change-key'
if [ "$mode" = --init ]; then
 [ ! -e "$d" ] || fail '已有身份目录，拒绝初始化。已有组件请直接无参数运行'
 mkdir "$tmp/keys"
 for k in $keys; do
  if [ "$backend" = openssl ]; then
   openssl genrsa -out "$tmp/keys/$k" 3072
  else
   ssh-keygen -q -t rsa -b 3072 -N '' -C "yx-$k" -f "$tmp/keys/$k" </dev/null
  fi
 done
 identity=$tmp/keys
else
 identity=$d
fi
# Re-encode only OpenSSL's public RSAPublicKey (DER) as the RFC 4253 wire format.
pem_public() {
 openssl rsa -in "$1" -passin pass: -RSAPublicKey_out -outform DER -out "$tmp/public.der" 2>/dev/null || return 1
 lua - "$tmp/public.der" > "$tmp/public.ssh" <<'LUA' || return 1
local f=assert(io.open(arg[1],"rb"))
local data=f:read("*a")
f:close()
local pos=1
local function byte()
 local v=assert(data:byte(pos))
 pos=pos+1
 return v
end
local function size(tag)
 assert(byte()==tag)
 local n=byte()
 if n==129 then return byte() end
 if n==130 then local high=byte();return high*256+byte() end
 assert(n<128)
 return n
end
local function integer()
 local n=size(2)
 assert(n>0 and n<=513 and pos+n-1<=#data)
 local s=data:sub(pos,pos+n-1)
 pos=pos+n
 return s
end
local function field(s)
 return string.char(0,0,math.floor(#s/256),#s%256)..s
end
local length=size(48)
assert(length==#data-pos+1)
local modulus=integer()
local exponent=integer()
assert(pos==#data+1 and #modulus>=257 and #exponent<=8)
io.write(field("ssh-rsa"),field(exponent),field(modulus))
LUA
 encode < "$tmp/public.ssh" > "$tmp/public.txt" || return 1
 tr -d '\r\n' < "$tmp/public.txt"
}
public() {
 key=$identity/$1
 [ -f "$key" ] && [ ! -L "$key" ] || fail "缺少独立身份 $1，已停止"
 if [ "$backend" = openssl ]; then
  public_line="ssh-rsa $(pem_public "$key")"
 else
  public_line=$(ssh-keygen -y -P '' -f "$key" </dev/null) || fail "无法获取 $1 公钥"
 fi
 pub=$(printf '%s\n' "$public_line" | awk 'NR==1 && $1=="ssh-rsa" && $2~/^AAAAB3NzaC1yc2E[A-Za-z0-9+\/=]+$/ && length($2)>=368 && length($2)<=800 {print $2}')
 [ -n "$pub" ] || fail '需要兼容的 RSA 公钥'
 printf '%s\n' "$pub" >>"$tmp/check"
 printf 'command="/data/yx-access/%s",no-pty,no-port-forwarding,no-agent-forwarding,no-X11-forwarding ssh-rsa %s %s\n' "$3" "$pub" "$4" > "$tmp/files/$2.pub"
}
public key paired snapshot yx-access
public lights-key lights lights yx-lights
public wifi-key wifi wifi-info yx-wifi-info
public view-key view wifi-view yx-wifi-view
public change-key change wifi-change yx-wifi-change
awk 'seen[$0]++ {exit 1}' "$tmp/check" || fail '五项授权必须使用独立身份'
(cd "$tmp/files" && tar -czf "$tmp/payload" peer paired.pub lights.pub wifi.pub view.pub change.pub snapshot lights wifi-info wifi-view wifi-change wifi-change.lua restore)
digest=$(sha256sum "$tmp/payload" | cut -d' ' -f1)
sed "s/@DIGEST@/$digest/g" "$tmp/template" > "$tmp/result"
encode < "$tmp/payload" >> "$tmp/result"
[ "$(wc -c < "$tmp/result")" -le 100000 ] || fail '生成包过大'
if [ "$mode" = --stdout ]; then cat "$tmp/result"; exit 0; fi
if [ "$mode" = --init ]; then
 # No private key is ever copied to the public payload. Do not replace an existing directory.
 mkdir -m 700 "$d" || fail '身份目录已存在'
 rollback_init() {
  for k in $keys; do
   if [ ! -L "$d/$k" ] && cmp -s "$identity/$k" "$d/$k"; then rm -f "$d/$k"; fi
  done
  rmdir "$d" 2>/dev/null || :
 }
 trap 'rollback_init; rm -rf "$tmp"' EXIT
 for k in $keys; do cp "$identity/$k" "$d/$k"; done
 touch "$d/first-pair"
 trap 'rm -rf "$tmp"' EXIT
fi
out=$(mktemp /tmp/xiaomi-rd08.XXXXXX)
cp "$tmp/result" "$out"
echo '已生成专属脚本，请保密。复制到小米时命名为 xiaomi-rd08.sh。'
sha256sum "$out"
exit 0
__SOURCE__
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
