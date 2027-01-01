#!/bin/sh
# Run from the extracted directory on the SR1010. Registration only.
set -eu
cd "$(dirname "$0")"
test "$(id -u)" = 0
test "$(cat /tmp/sysinfo/board_name)" = zte,zx279133-sr1010
base=/usr/share/ucode/luci/template/themes
for file in header footer sysauth; do
    test -r "$base/bootstrap/$file.ut"
done
test -r /www/luci-static/resources/menu-bootstrap.js
test -r /www/luci-static/resources/view/bootstrap/sysauth.js
test -z "$(uci changes luci)"
test "$(uci -q get luci.themes.Bootstrap)" = /luci-static/bootstrap
test -n "$(uci -q get luci.main.mediaurlbase)"
test -z "$(uci -q get luci.themes.YunxingLite || true)"
(cd files && sha256sum -c ../files.sha256)
while read -r hash file; do
    case "$file" in
        usr/share/ucode/luci/template/themes/yunxing-lite/*.ut|usr/share/luci/menu.d/luci-theme-yunxing-lite.json|www/luci-static/resources/yunxing-lite-menu.js|www/luci-static/resources/view/yunxing-lite.js|www/luci-static/yunxing-lite/style.css) ;;
        *) exit 1 ;;
    esac
    case "$file" in *..*) exit 1 ;; esac
    if test -e "/$file" || test -L "/$file"; then
        echo "File exists, stopped: /$file" >&2
        exit 1
    fi
done < files.sha256
while read -r hash file; do
    mkdir -p "/${file%/*}"
    cp "files/$file" "/$file"
    chmod 644 "/$file"
done < files.sha256
list="$PWD/files.sha256"
(cd / && sha256sum -c "$list")
uci set luci.themes.YunxingLite=/luci-static/yunxing-lite
uci commit luci
echo 'YunxingLite registered. Current theme has not changed.'
