#!/bin/sh
# Local only. Tests exercise mock events and generated fixtures, never the live router.
set -eu
cd "$(dirname "$0")/../.."
node_check() {
  node "$@"
}
suite=maintenance/yunxing-lite-checks
theme=maintenance/yunxing-lite
view=$theme/files/www/luci-static/resources/view/yunxing-lite.js
node_check --check "$view"
node_check --check "$theme/files/www/luci-static/resources/yunxing-lite-menu.js"
node_check "$suite/lite-test.cjs" "$theme"
for check in all-menu-test yx-rates-test yx-temp-test; do
  node_check "$suite/$check.cjs" "$view"
done
for check in nav devices access wifi yx-modal-check-test yx-modal-check-pack; do
  node_check "$suite/$check.cjs" --delta
done
sh -n "$theme/install.sh"
sh -n "$theme/rollback.sh"
(cd "$theme/files" && shasum -a 256 -c ../files.sha256)
