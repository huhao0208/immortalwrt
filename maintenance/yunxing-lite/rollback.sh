#!/bin/sh
# Return to Bootstrap only if YunxingLite is still selected.
set -eu
test "$(id -u)" = 0
test "$(uci -q get luci.main.mediaurlbase)" = /luci-static/yunxing-lite || exit 0
test -z "$(uci changes luci)"
test "$(uci -q get luci.themes.Bootstrap)" = /luci-static/bootstrap
test -r /usr/share/ucode/luci/template/themes/bootstrap/header.ut
uci set luci.main.mediaurlbase=/luci-static/bootstrap
uci commit luci
echo 'Bootstrap selected. Reload your browser.'
