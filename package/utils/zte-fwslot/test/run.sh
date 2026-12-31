#!/bin/bash
# End-to-end test of zte-fwslot on file-backed fake flash (see fakemtd.c).
#   run.sh <zte-fwslot> <fakemtd.so> <vendor.bin> <openwrt.bin> <workdir>
set -u
set -o pipefail
TOOL=$1 SHIM=$2 VENDOR=$3 OWRT=$4 WORK=$5
mkdir -p "$WORK" || exit 1
R=$(mktemp -d "$WORK/fake.XXXXXX") || exit 1
trap 'rm -rf "$R"' EXIT
S0=0x600000 S1=0x2f00000
pass=0 fail=0

ok()   { pass=$((pass + 1)); printf '  ok    %s\n' "$1"; }
bad()  { fail=$((fail + 1)); printf '  FAIL  %s\n' "$1"; }
t()    { if eval "$2"; then ok "$1"; else bad "$1"; fi; }

fw()   {
	export FAKE_PROTECT_STOCK=1
	[ "$1" != switch ] || unset FAKE_PROTECT_STOCK
	LD_PRELOAD=$SHIM FAKE_ROOT=$R "$TOOL" "$@"; }
run_in() { echo "$1" > "$R/sys/firmware/zx279133/slot_offset"; }   # which slot "booted"
json() { fw info -j | python3 -c "import json,sys; d=json.load(sys.stdin); print(eval(sys.argv[1]))" "$1"; }

fresh() {
	rm -f "$R/badlist"; mkdir -p "$R/dev" "$R/sys/class/mtd/mtd1" "$R/sys/class/mtd/mtd2" "$R/sys/firmware/zx279133"
	for n in 1 2; do
		python3 - "$R/dev/mtd$n" <<'EOF'
import sys
with open(sys.argv[1], "wb") as f:
    f.write(b"\xff" * 0x2900000)
EOF
	done
	echo 6291456  > "$R/sys/class/mtd/mtd1/offset"
	echo 49283072 > "$R/sys/class/mtd/mtd2/offset"
	mkdir -p "$R/proc/self"
	echo "tmpfs / tmpfs rw 0 0" > "$R/proc/self/mounts"
	echo firmware-slot1 > "$R/sys/class/mtd/mtd1/name"
	echo firmware-slot2 > "$R/sys/class/mtd/mtd2/name"
	unset FAKE_BAD FAKE_WRITE_FAIL FAKE_ERASE_FAIL FAKE_CORRUPT
}

echo "== fresh flash, nothing installed"
fresh; run_in $S0
fw info -j >/dev/null || { echo "Cannot access simulated MTDs" >&2; exit 1; }
t "info on empty flash reports two invalid slots"  '[ "$(json "[s[\"valid\"] for s in d[\"slots\"]]")" = "[False, False]" ]'
t "switch with nothing to switch to is refused"     '! fw switch 2>/dev/null'

# Provision fixtures directly. The production flasher must never create slot 0.
seed() {
	python3 "$(dirname "$0")/seed.py" "$R" "$VENDOR" "$OWRT" || exit 1
	run_in $S1
	sha256sum "$R/dev/mtd1" > "$R/factory.sha"
}
stock_ok() { sha256sum -c "$R/factory.sha" >/dev/null; }
unchanged() { stock_ok && sha256sum -c "$R/current.sha" >/dev/null; }

echo "== factory and current slot guards"
seed
sha256sum "$R/dev/mtd2" > "$R/current.sha"
t "preflight is read only" 'fw check-upgrade "$OWRT" && unchanged'
run_in $S0
t "refuse when running in slot 0" '! fw flash "$OWRT" && unchanged'
run_in $S1
echo "overlayfs:/overlay / overlay rw 0 0" > "$R/proc/self/mounts"
t "flash refused on live root" '! fw flash "$OWRT" && unchanged'
echo "tmpfs / tmpfs rw 0 0" > "$R/proc/self/mounts"
echo "mtd /rom squashfs ro 0 0" >> "$R/proc/self/mounts"
t "flash refused if old root remains" '! fw flash "$OWRT" && unchanged'
echo "tmpfs / tmpfs rw 0 0" > "$R/proc/self/mounts"
echo wrong > "$R/sys/class/mtd/mtd2/name"
t "reject unexpected partition" '! fw flash "$OWRT" && unchanged'
echo firmware-slot2 > "$R/sys/class/mtd/mtd2/name"
export FAKE_ERASE_FAIL=1
t "erase failure aborts" '! fw flash "$OWRT" && unchanged'
unset FAKE_ERASE_FAIL
export FAKE_STOP_AT=2:0x0
t "interrupted before payload erase leaves only factory selected" '! fw flash "$OWRT" && stock_ok && [ "$(json "d[\"next\"]")" = 0 ]'
unset FAKE_STOP_AT
fresh; seed
head -c 4096 "$OWRT" > "$R/truncated.bin"
t "truncated image refused" '! fw flash "$R/truncated.bin" && unchanged'
t "upgrade in slot 1" 'fw flash "$OWRT" && stock_ok'
t "new version verified" 'fw check-upgrade "$OWRT" && stock_ok'
t "repeat upgrade stays in slot 1" 'fw flash "$OWRT" && stock_ok && [ "$(json "d[\"slots\"][1][\"serial\"]")" = 5 ]'
v0=$(json 'd["slots"][0]["version"]'); echo "        slot 0 version: $v0"
t "slot 0 holds the vendor firmware"  '[ -n "$v0" ] && [[ "$v0" != *ImmortalWrt* ]]'
t "slot 1 holds ImmortalWrt"          'json "d[\"slots\"][1][\"version\"]" | grep -q ImmortalWrt'
t "newest header wins: next boot is slot 1" '[ "$(json "d[\"next\"]")" = 1 ]'
t "running slot is reported"          '[ "$(json "d[\"running\"]")" = 1 ]'
fw info | sed 's/^/        /'

echo "== switch back to the vendor system"
run_in $S1
t "switch succeeded"                   'fw switch'
t "next boot is now slot 0"            '[ "$(json "d[\"next\"]")" = 0 ]'
t "serial of slot 0 is the highest"    '[ "$(json "d[\"slots\"][0][\"serial\"] > d[\"slots\"][1][\"serial\"]")" = True ]'

t "pending switch blocks upgrade" '! fw check-upgrade "$OWRT"'
echo "== silent corruption must not publish the new header"
fresh; seed
export FAKE_CORRUPT="2:0x180000"
t "corrupt kernel magic blocks publishing" '! fw flash "$OWRT" && stock_ok && [ "$(json "d[\"next\"]")" = 0 ]'
fresh; seed
export FAKE_CORRUPT="2:0x200000"
t "payload failure preserves factory and no new header" '! fw flash "$OWRT" && stock_ok && [ "$(json "d[\"next\"]")" = 0 ]'
echo "== corruption is caught before the serial is touched"
for what in "uboot:100" "kernel:$((0x180020 + 4096))" "rootfs:$(($(cat "$R/fs-start") + 100000))"; do
	name=${what%%:*} ofs=${what##*:}
	fresh; seed
	sha256sum "$R/dev/mtd2" > "$R/current.sha"
	before=$(json 'd["slots"][0]["serial"]')
	python3 - "$R/dev/mtd1" "$ofs" <<'PYTHON' || exit 1
import sys
with open(sys.argv[1], 'r+b') as f:
    f.seek(int(sys.argv[2]))
    byte = f.read(1)[0]
    f.seek(-1, 1)
    f.write(bytes([byte ^ 1]))
PYTHON
	run_in $S1
	t "damaged $name prevents upgrade" '! fw flash "$OWRT" && sha256sum -c "$R/current.sha"'
	out=$(fw switch 2>&1); rc=$?
	t "damaged $name: switch refused ($out)" '[ $rc -ne 0 ] && echo "$out" | grep -q damaged'
	t "damaged $name: serial untouched"      '[ "$(json "d[\"slots\"][0][\"serial\"]")" = "$before" ]'
done

echo "== bad blocks in the payload are skipped consistently"
fresh
export FAKE_BAD="2:0x200000,2:0x400000"       # mtd2 is slot 1: blocks 16 and 32
seed; n=$(fw flash "$OWRT" 2>&1 | grep -c "skip bad block"); echo "        skipped $n bad blocks"
t "both bad blocks were skipped while writing"           '[ "$n" -eq 2 ] && stock_ok'
run_in $S0
t "a slot with bad blocks verifies when they are known"  'fw switch 2>/dev/null'
unset FAKE_BAD
t "read without skipping it fails, so they really were skipped" '! fw switch 2>/dev/null'

echo "== a block that refuses a write is marked bad, and the slot still verifies"
fresh; seed
export FAKE_WRITE_FAIL="2:0x300000"
t "retries after failed block" 'fw flash "$OWRT" && stock_ok'
run_in $S0
t "the failed block is in the bad block list"            'grep -q "^2 300000" "$R/badlist"'
unset FAKE_WRITE_FAIL
t "the slot written around the failed block verifies"    'fw switch 2>/dev/null'

echo "== unknown running slot is refused rather than guessed"
fresh; seed
rm -f "$R/sys/firmware/zx279133/slot_offset"
t "flash refuses"  '! fw flash "$OWRT" 2>/dev/null'
t "switch refuses" '! fw switch 2>/dev/null'

echo
echo "passed $pass, failed $fail"
[ "$fail" -eq 0 ]
