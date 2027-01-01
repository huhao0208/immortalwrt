#!/bin/sh
# Install only the helper used by LuCI's existing getTempInfo method.
set -eu
umask 077
test "$(id -u)" = 0
test "$(cat /tmp/sysinfo/board_name)" = zte,zx279133-sr1010
dst=/sbin/tempinfo
if [ -e "$dst" ] || [ -L "$dst" ]; then
    echo "Existing tempinfo left untouched" >&2
    exit 1
fi
tmp="$(mktemp /sbin/.sr1010-tempinfo.XXXXXX)"
trap 'rm -f "$tmp"' EXIT
cat >"$tmp" <<'TEMPINFO'
#!/bin/sh
# SR1010 SoC temperature (millidegrees). No arguments, no background sampler.
zone=/sys/class/thermal/thermal_zone0
IFS= read -r type <"$zone/type" && [ "$type" = soc-thermal ] || exit 1
IFS= read -r raw <"$zone/temp" || exit 1
digits=${raw#-}
case "$digits" in ''|*[!0-9]*|0?*) exit 1 ;; esac
[ "${#digits}" -le 6 ] && [ "$raw" -ge -40000 ] && [ "$raw" -le 150000 ] || exit 1
tenths=$(( (digits + 50) / 100 ))
sign=
if [ "$raw" -lt 0 ] && [ "$tenths" -ne 0 ]; then sign=-; fi
printf '%s%d.%d°C' "$sign" "$((tenths / 10))" "$((tenths % 10))"
TEMPINFO
chmod 755 "$tmp"
"$tmp" >/dev/null
# A hard link never overwrites an existing helper. Keep the verified inode until RPC succeeds.
ln "$tmp" "$dst"
if reading="$(ubus call luci getTempInfo | jsonfilter -e '@.tempinfo')" &&
   printf '%s\n' "$reading" | grep -Eq '^-?[0-9]+[.][0-9]°C$'; then
    printf 'luci.getTempInfo %s\n' "$reading"
    sha256sum "$dst"
else
    if [ "$tmp" -ef "$dst" ]; then rm -f "$dst"; fi
    echo "Failed to verify luci.getTempInfo" >&2
    exit 1
fi
