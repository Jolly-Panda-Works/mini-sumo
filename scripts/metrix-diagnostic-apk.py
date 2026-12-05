"""Raise the Metrix SDK logger to DEBUG in the hash-pinned Bazaar APK."""
import hashlib
import struct
import zipfile
import zlib

with zipfile.ZipFile("mini_sumo-v1.46.16-bazaar.apk") as source, zipfile.ZipFile(
    "unsigned.apk", "w"
) as output:
    for entry in source.infolist():
        if entry.filename.startswith("META-INF/") and entry.filename.upper().endswith(
            (".RSA", ".DSA", ".EC", ".SF", "MANIFEST.MF")
        ):
            continue
        data = source.read(entry)
        if entry.filename == "classes3.dex":
            dex = bytearray(data)
            offset = 0x1F9CF0
            expected = bytes.fromhex("6200101569001615")
            if dex[offset : offset + len(expected)] != expected:
                raise SystemExit("Unexpected Metrix LOGCAT_LOG_LEVEL instruction")
            dex[offset + 2 : offset + 4] = bytes.fromhex("0e15")
            dex[12:32] = hashlib.sha1(dex[32:]).digest()
            struct.pack_into("<I", dex, 8, zlib.adler32(dex[12:]))
            data = dex
        output.writestr(entry, data)
