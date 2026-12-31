"""Create file-backed slot fixtures. Never open an MTD device or export an image."""
import os
from pathlib import Path
import struct
import sys
import zlib

root, vendor, current = map(Path, sys.argv[1:])
block = 0x20000
for n, image in enumerate([vendor, current], 1):
    dest = root / 'dev' / f'mtd{n}'
    if not dest.is_file() or dest.is_symlink() or dest.stat().st_size != 0x2900000:
        raise SystemExit('Expected a regular fake partition')
    data = image.read_bytes()
    off = 20 + struct.unpack_from('<I', data, 16)[0]
    header = bytearray(data[off:off+512])
    body = data[off+512:]
    if n == 1:
        (root / 'fs-start').write_text(str(struct.unpack_from('<I', header, 68)[0] - off - 512))
    if n == 1 and vendor == current:
        # CI has no stock firmware. Give its isolated fixture the factory
        # version format and zero start field observed on factory devices.
        header[16:48] = b'V1.0-test'.ljust(32, b'\0')
        struct.pack_into('<I', header, 164, zlib.crc32(header[:164]))
    struct.pack_into('<II', header, 496, 0 if n == 1 else 0x2f00000, n+1)
    struct.pack_into('<I', header, 508, zlib.crc32(header[:508]))
    raw = body + b'\xff' * (-len(body) % block) + header
    bad = {int(o, 0) for d, o in (x.split(':') for x in os.getenv('FAKE_BAD', '').split(',') if x) if int(d) == n}
    with dest.open('r+b') as f:
        for start in range(0, len(raw), block):
            while f.tell() in bad:
                f.seek(block, 1)
            f.write(raw[start:start+block])
