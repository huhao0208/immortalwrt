#!/bin/sh
# Pass the include path in CPPFLAGS and a compatible nDPI 5 library in LIBS.
set -eu
base=$(CDPATH= cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
${CC:-cc} -Wall -Wextra -Werror ${CPPFLAGS:-} ${CFLAGS:-} "$base/tests/offline.c" \
	${LDFLAGS:-} ${LIBS:--lndpi -lpcap -lm -lpthread} -o offline
./offline
jq -e '.state=="running" and .flows==1 and .sampled==1 and .apps[0].name=="DNS" and .apps[0].bytes==57' status.json
! grep -Eq 'example|192[.]0[.]2' status.json
sed "s|/var/run/srdpi|$tmp/run|g" "$base/files/init" > init
. ./init
uci() { echo 0; }
start_service
jq -e '.state=="disabled" and .apps==[]' run/status.json
grep -Fxq "	option enabled '0'" "$base/files/config"
