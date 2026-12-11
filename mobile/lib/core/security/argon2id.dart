import 'dart:convert';
import 'dart:typed_data';

bool verifyArgon2idPhc(String password, String phcHash) {
  if (!phcHash.startsWith(r'$argon2id$')) return false;
  final parts = phcHash.split(r'$');
  if (parts.length != 6) return false;

  int? m;
  int? t;
  int? p;
  for (final kv in parts[3].split(',')) {
    final idx = kv.indexOf('=');
    if (idx <= 0) continue;
    final k = kv.substring(0, idx);
    final v = int.tryParse(kv.substring(idx + 1));
    if (k == 'm') m = v;
    if (k == 't') t = v;
    if (k == 'p') p = v;
  }
  if (m == null || t == null || p == null || m <= 0 || t <= 0 || p <= 0) {
    return false;
  }

  final salt = _decodeBase64NoPad(parts[4]);
  final expected = _decodeBase64NoPad(parts[5]);
  if (expected.isEmpty) return false;

  final derived = argon2id(
    utf8.encode(password),
    salt,
    m: m,
    t: t,
    p: p,
    dkLen: expected.length,
  );

  if (derived.length != expected.length) return false;
  var diff = 0;
  for (var i = 0; i < derived.length; i++) {
    diff |= derived[i] ^ expected[i];
  }
  return diff == 0;
}

Uint8List _decodeBase64NoPad(String input) {
  final padLen = (4 - (input.length % 4)) % 4;
  return base64Decode(input + '=' * padLen);
}

Uint8List argon2id(
  List<int> password,
  List<int> salt, {
  required int m,
  required int t,
  required int p,
  required int dkLen,
}) {
  const int syncPoints = 4;
  final int lanes = p;
  int memoryBlocks = m;
  if (memoryBlocks < 2 * syncPoints * lanes) {
    memoryBlocks = 2 * syncPoints * lanes;
  }
  final int segmentLength = memoryBlocks ~/ (lanes * syncPoints);
  memoryBlocks = segmentLength * lanes * syncPoints;
  final int laneLength = segmentLength * syncPoints;

  final h0Input = BytesBuilder(copy: false);
  h0Input.add(_le32(p));
  h0Input.add(_le32(dkLen));
  h0Input.add(_le32(m));
  h0Input.add(_le32(t));
  h0Input.add(_le32(0x13));
  h0Input.add(_le32(2));
  h0Input.add(_le32(password.length));
  h0Input.add(password);
  h0Input.add(_le32(salt.length));
  h0Input.add(salt);
  h0Input.add(_le32(0));
  h0Input.add(_le32(0));
  final h0 = _blake2b(h0Input.toBytes(), 64);

  final blocks = List<Uint32List>.generate(
    memoryBlocks,
    (_) => Uint32List(256),
    growable: false,
  );

  for (var lane = 0; lane < lanes; lane++) {
    for (var idx = 0; idx < 2; idx++) {
      final seed = Uint8List(72);
      seed.setRange(0, 64, h0);
      _writeLe32(seed, 64, idx);
      _writeLe32(seed, 68, lane);
      final blkBytes = _blake2bLong(seed, 1024);
      blocks[lane * laneLength + idx] = _bytesToU32(blkBytes);
    }
  }

  final tmpAddressBlock = Uint32List(256);
  final tmpInputBlock = Uint32List(256);
  final tmpZeroBlock = Uint32List(256);
  final tmpR = Uint32List(256);
  final tmpZ = Uint32List(256);

  for (var pass = 0; pass < t; pass++) {
    for (var slice = 0; slice < syncPoints; slice++) {
      for (var lane = 0; lane < lanes; lane++) {
        final bool dataIndependent = (pass == 0 && slice < 2);
        int addressCounter = 0;
        if (dataIndependent) {
          tmpInputBlock.fillRange(0, 256, 0);
          tmpInputBlock[0] = pass;
          tmpInputBlock[2] = lane;
          tmpInputBlock[4] = slice;
          tmpInputBlock[6] = memoryBlocks;
          tmpInputBlock[8] = t;
          tmpInputBlock[10] = 2;
        }

        final int startIndex = (pass == 0 && slice == 0) ? 2 : 0;
        for (var index = startIndex; index < segmentLength; index++) {
          final int currentOffset =
              lane * laneLength + slice * segmentLength + index;
          final int prevOffset = (currentOffset % laneLength == 0)
              ? currentOffset + laneLength - 1
              : currentOffset - 1;

          int j1;
          int j2;
          if (dataIndependent) {
            if (index % 128 == 0 ||
                index == startIndex && addressCounter == 0) {
              addressCounter++;
              tmpInputBlock[12] = addressCounter;
              _compress(
                tmpZeroBlock,
                tmpInputBlock,
                tmpAddressBlock,
                tmpR,
                tmpZ,
              );
              _compress(
                tmpZeroBlock,
                tmpAddressBlock,
                tmpAddressBlock,
                tmpR,
                tmpZ,
              );
            }
            final int addrWordIdx = (index % 128) * 2;
            j1 = tmpAddressBlock[addrWordIdx];
            j2 = tmpAddressBlock[addrWordIdx + 1];
          } else {
            final prevBlk = blocks[prevOffset];
            j1 = prevBlk[0];
            j2 = prevBlk[1];
          }

          int refLane = (pass == 0 && slice == 0) ? lane : (j2 % lanes);
          int referenceAreaSize;
          if (pass == 0) {
            if (slice == 0) {
              referenceAreaSize = index - 1;
            } else if (refLane == lane) {
              referenceAreaSize = slice * segmentLength + index - 1;
            } else {
              referenceAreaSize = slice * segmentLength - (index == 0 ? 1 : 0);
            }
          } else {
            if (refLane == lane) {
              referenceAreaSize = laneLength - segmentLength + index - 1;
            } else {
              referenceAreaSize =
                  laneLength - segmentLength - (index == 0 ? 1 : 0);
            }
          }

          final int relPos = _indexAlpha(j1, referenceAreaSize);
          final int startPos = (pass != 0 && slice != syncPoints - 1)
              ? (slice + 1) * segmentLength
              : 0;
          final int refIndex = (startPos + relPos) % laneLength;
          final int refOffset = refLane * laneLength + refIndex;

          if (pass == 0) {
            _compress(
              blocks[prevOffset],
              blocks[refOffset],
              blocks[currentOffset],
              tmpR,
              tmpZ,
            );
          } else {
            _compressXor(
              blocks[prevOffset],
              blocks[refOffset],
              blocks[currentOffset],
              tmpR,
              tmpZ,
            );
          }
        }
      }
    }
  }

  final finalBlock = Uint32List.fromList(blocks[laneLength - 1]);
  for (var lane = 1; lane < lanes; lane++) {
    final last = blocks[lane * laneLength + laneLength - 1];
    for (var i = 0; i < 256; i++) {
      finalBlock[i] ^= last[i];
    }
  }

  return _blake2bLong(_u32ToBytes(finalBlock), dkLen);
}

int _indexAlpha(int j1, int referenceAreaSize) {
  final int x = (j1 * j1) >>> 32;
  final int y = (referenceAreaSize * x) >>> 32;
  return referenceAreaSize - 1 - y;
}

void _compress(
  Uint32List x,
  Uint32List y,
  Uint32List out,
  Uint32List r,
  Uint32List z,
) {
  for (var i = 0; i < 256; i++) {
    r[i] = x[i] ^ y[i];
  }
  z.setAll(0, r);
  _permuteArgon2(z);
  for (var i = 0; i < 256; i++) {
    out[i] = r[i] ^ z[i];
  }
}

void _compressXor(
  Uint32List x,
  Uint32List y,
  Uint32List out,
  Uint32List r,
  Uint32List z,
) {
  for (var i = 0; i < 256; i++) {
    r[i] = x[i] ^ y[i];
  }
  z.setAll(0, r);
  _permuteArgon2(z);
  for (var i = 0; i < 256; i++) {
    out[i] ^= r[i] ^ z[i];
  }
}

void _permuteArgon2(Uint32List v) {
  for (var i = 0; i < 8; i++) {
    final base = i * 32;
    _p(
      v,
      base + 0,
      base + 2,
      base + 4,
      base + 6,
      base + 8,
      base + 10,
      base + 12,
      base + 14,
      base + 16,
      base + 18,
      base + 20,
      base + 22,
      base + 24,
      base + 26,
      base + 28,
      base + 30,
    );
  }
  for (var i = 0; i < 8; i++) {
    final base = i * 4;
    _p(
      v,
      base + 0,
      base + 2,
      base + 32,
      base + 34,
      base + 64,
      base + 66,
      base + 96,
      base + 98,
      base + 128,
      base + 130,
      base + 160,
      base + 162,
      base + 192,
      base + 194,
      base + 224,
      base + 226,
    );
  }
}

void _p(
  Uint32List v,
  int i0,
  int i1,
  int i2,
  int i3,
  int i4,
  int i5,
  int i6,
  int i7,
  int i8,
  int i9,
  int i10,
  int i11,
  int i12,
  int i13,
  int i14,
  int i15,
) {
  _gA(v, i0, i4, i8, i12);
  _gA(v, i1, i5, i9, i13);
  _gA(v, i2, i6, i10, i14);
  _gA(v, i3, i7, i11, i15);
  _gA(v, i0, i5, i10, i15);
  _gA(v, i1, i6, i11, i12);
  _gA(v, i2, i7, i8, i13);
  _gA(v, i3, i4, i9, i14);
}

void _gA(Uint32List v, int a, int b, int c, int d) {
  _fBlaMka(v, a, b);
  _rotr64(v, d, a, 32);
  _fBlaMka(v, c, d);
  _rotr64(v, b, c, 24);
  _fBlaMka(v, a, b);
  _rotr64(v, d, a, 16);
  _fBlaMka(v, c, d);
  _rotr64(v, b, c, 63);
}

void _fBlaMka(Uint32List v, int a, int b) {
  final int alo = v[a];
  final int ahi = v[a + 1];
  final int blo = v[b];
  final int bhi = v[b + 1];

  final int a0 = alo & 0xffff;
  final int a1 = alo >>> 16;
  final int b0 = blo & 0xffff;
  final int b1 = blo >>> 16;

  final int p00 = a0 * b0;
  final int p01 = a0 * b1;
  final int p10 = a1 * b0;
  final int p11 = a1 * b1;

  final int mid = (p00 >>> 16) + (p01 & 0xffff) + (p10 & 0xffff);
  final int mulLo = ((mid & 0xffff) << 16) | (p00 & 0xffff);
  final int mulHi =
      (p11 + (p01 >>> 16) + (p10 >>> 16) + (mid >>> 16)) & 0xffffffff;

  final int twoMulLo = (mulLo << 1) & 0xffffffff;
  final int twoMulHi = ((mulHi << 1) | (mulLo >>> 31)) & 0xffffffff;

  final int sumLo = alo + blo + twoMulLo;
  final int carry = sumLo ~/ 0x100000000;
  v[a] = sumLo & 0xffffffff;
  v[a + 1] = (ahi + bhi + twoMulHi + carry) & 0xffffffff;
}

void _rotr64(Uint32List v, int d, int a, int r) {
  final int xlo = v[d] ^ v[a];
  final int xhi = v[d + 1] ^ v[a + 1];
  if (r == 32) {
    v[d] = xhi;
    v[d + 1] = xlo;
  } else if (r < 32) {
    v[d] = ((xlo >>> r) | (xhi << (32 - r))) & 0xffffffff;
    v[d + 1] = ((xhi >>> r) | (xlo << (32 - r))) & 0xffffffff;
  } else {
    final int r2 = r - 32;
    v[d] = ((xhi >>> r2) | (xlo << (32 - r2))) & 0xffffffff;
    v[d + 1] = ((xlo >>> r2) | (xhi << (32 - r2))) & 0xffffffff;
  }
}

Uint8List _blake2bLong(Uint8List input, int outLen) {
  if (outLen <= 64) {
    final buf = BytesBuilder(copy: false)
      ..add(_le32(outLen))
      ..add(input);
    return _blake2b(buf.toBytes(), outLen);
  }

  final out = Uint8List(outLen);
  final firstBuf = BytesBuilder(copy: false)
    ..add(_le32(outLen))
    ..add(input);
  var v = _blake2b(firstBuf.toBytes(), 64);
  out.setRange(0, 32, v.sublist(0, 32));

  var pos = 32;
  while (outLen - pos > 64) {
    v = _blake2b(v, 64);
    out.setRange(pos, pos + 32, v.sublist(0, 32));
    pos += 32;
  }

  final rem = outLen - pos;
  final last = _blake2b(v, rem);
  out.setRange(pos, outLen, last);
  return out;
}

const List<int> _blake2bIv = [
  0xf3bcc908,
  0x6a09e667,
  0x84caa73b,
  0xbb67ae85,
  0xfe94f82b,
  0x3c6ef372,
  0x5f1d36f1,
  0xa54ff53a,
  0xade682d1,
  0x510e527f,
  0x2b3e6c1f,
  0x9b05688c,
  0xfb41bd6b,
  0x1f83d9ab,
  0x137e2179,
  0x5be0cd19,
];

const List<List<int>> _blake2bSigma = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
  [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
  [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
  [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
  [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
];

Uint8List _blake2b(Uint8List input, int outLen) {
  final h = Uint32List.fromList(_blake2bIv);
  h[0] ^= 0x01010000 ^ outLen;

  final int len = input.length;
  int offset = 0;
  int tLo = 0;
  int tHi = 0;

  while (len - offset > 128) {
    final sum = tLo + 128;
    tLo = sum & 0xffffffff;
    if (sum >= 0x100000000) tHi = (tHi + 1) & 0xffffffff;
    _blake2bCompress(h, input, offset, tLo, tHi, false);
    offset += 128;
  }

  final lastBlock = Uint8List(128);
  final rem = len - offset;
  lastBlock.setRange(0, rem, input, offset);
  final sum = tLo + rem;
  tLo = sum & 0xffffffff;
  if (sum >= 0x100000000) tHi = (tHi + 1) & 0xffffffff;
  _blake2bCompress(h, lastBlock, 0, tLo, tHi, true);

  final out = Uint8List(outLen);
  final hBytes = _u32ToBytes(h);
  out.setRange(0, outLen, hBytes);
  return out;
}

void _blake2bCompress(
  Uint32List h,
  Uint8List block,
  int offset,
  int tLo,
  int tHi,
  bool isLast,
) {
  final m = Uint32List(32);
  for (var i = 0; i < 32; i++) {
    final j = offset + i * 4;
    m[i] =
        block[j] |
        (block[j + 1] << 8) |
        (block[j + 2] << 16) |
        (block[j + 3] << 24);
  }

  final v = Uint32List(32);
  for (var i = 0; i < 16; i++) {
    v[i] = h[i];
    v[i + 16] = _blake2bIv[i];
  }
  v[24] ^= tLo;
  v[25] ^= tHi;
  if (isLast) {
    v[28] ^= 0xffffffff;
    v[29] ^= 0xffffffff;
  }

  for (var r = 0; r < 12; r++) {
    final s = _blake2bSigma[r];
    _bG(
      v,
      0,
      4,
      8,
      12,
      m[s[0] * 2],
      m[s[0] * 2 + 1],
      m[s[1] * 2],
      m[s[1] * 2 + 1],
    );
    _bG(
      v,
      1,
      5,
      9,
      13,
      m[s[2] * 2],
      m[s[2] * 2 + 1],
      m[s[3] * 2],
      m[s[3] * 2 + 1],
    );
    _bG(
      v,
      2,
      6,
      10,
      14,
      m[s[4] * 2],
      m[s[4] * 2 + 1],
      m[s[5] * 2],
      m[s[5] * 2 + 1],
    );
    _bG(
      v,
      3,
      7,
      11,
      15,
      m[s[6] * 2],
      m[s[6] * 2 + 1],
      m[s[7] * 2],
      m[s[7] * 2 + 1],
    );
    _bG(
      v,
      0,
      5,
      10,
      15,
      m[s[8] * 2],
      m[s[8] * 2 + 1],
      m[s[9] * 2],
      m[s[9] * 2 + 1],
    );
    _bG(
      v,
      1,
      6,
      11,
      12,
      m[s[10] * 2],
      m[s[10] * 2 + 1],
      m[s[11] * 2],
      m[s[11] * 2 + 1],
    );
    _bG(
      v,
      2,
      7,
      8,
      13,
      m[s[12] * 2],
      m[s[12] * 2 + 1],
      m[s[13] * 2],
      m[s[13] * 2 + 1],
    );
    _bG(
      v,
      3,
      4,
      9,
      14,
      m[s[14] * 2],
      m[s[14] * 2 + 1],
      m[s[15] * 2],
      m[s[15] * 2 + 1],
    );
  }

  for (var i = 0; i < 16; i++) {
    h[i] ^= v[i] ^ v[i + 16];
  }
}

void _bG(
  Uint32List v,
  int a,
  int b,
  int c,
  int d,
  int xLo,
  int xHi,
  int yLo,
  int yHi,
) {
  final ia = a * 2;
  final ib = b * 2;
  final ic = c * 2;
  final id = d * 2;

  _add64(v, ia, ib, xLo, xHi);
  _rotr64(v, id, ia, 32);
  _add64(v, ic, id, 0, 0);
  _rotr64(v, ib, ic, 24);
  _add64(v, ia, ib, yLo, yHi);
  _rotr64(v, id, ia, 16);
  _add64(v, ic, id, 0, 0);
  _rotr64(v, ib, ic, 63);
}

void _add64(Uint32List v, int a, int b, int xLo, int xHi) {
  final int sumLo = v[a] + v[b] + xLo;
  final int carry = sumLo ~/ 0x100000000;
  v[a] = sumLo & 0xffffffff;
  v[a + 1] = (v[a + 1] + v[b + 1] + xHi + carry) & 0xffffffff;
}

Uint8List _le32(int val) {
  return Uint8List(4)
    ..[0] = val & 0xff
    ..[1] = (val >>> 8) & 0xff
    ..[2] = (val >>> 16) & 0xff
    ..[3] = (val >>> 24) & 0xff;
}

void _writeLe32(Uint8List buf, int offset, int val) {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
  buf[offset + 2] = (val >>> 16) & 0xff;
  buf[offset + 3] = (val >>> 24) & 0xff;
}

Uint32List _bytesToU32(Uint8List bytes) {
  final out = Uint32List(bytes.length ~/ 4);
  for (var i = 0; i < out.length; i++) {
    final j = i * 4;
    out[i] =
        bytes[j] |
        (bytes[j + 1] << 8) |
        (bytes[j + 2] << 16) |
        (bytes[j + 3] << 24);
  }
  return out;
}

Uint8List _u32ToBytes(Uint32List words) {
  final out = Uint8List(words.length * 4);
  for (var i = 0; i < words.length; i++) {
    final j = i * 4;
    final w = words[i];
    out[j] = w & 0xff;
    out[j + 1] = (w >>> 8) & 0xff;
    out[j + 2] = (w >>> 16) & 0xff;
    out[j + 3] = (w >>> 24) & 0xff;
  }
  return out;
}
