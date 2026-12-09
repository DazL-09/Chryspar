import crypto from 'crypto';
import { pathToFileURL } from 'url';
import bcrypt from 'bcryptjs';

const ARGON2_M = 19456; // 19 MiB (OWASP minimum recommended)
const ARGON2_T = 2;
const ARGON2_P = 1;
const ARGON2_DKLEN = 32;

function toBase64NoPad(buf: Uint8Array): string {
  return Buffer.from(buf).toString('base64').replace(/=+$/, '');
}

function fromBase64NoPad(b64: string): Buffer {
  const padLen = (4 - (b64.length % 4)) % 4;
  return Buffer.from(b64 + '='.repeat(padLen), 'base64');
}

const dynamicImport = new Function('specifier', 'return import(specifier)') as (
  specifier: string
) => Promise<typeof import('@noble/hashes/argon2.js')>;

async function getArgon2idAsync() {
  // Keep require.resolve statically visible so @vercel/nft bundles @noble/hashes,
  // while loading via native import() to avoid ERR_REQUIRE_ESM on Vercel.
  const resolved = require.resolve('@noble/hashes/argon2.js');
  const mod = await dynamicImport(pathToFileURL(resolved).href);
  return mod.argon2idAsync;
}

/**
 * Hash a 6-digit Cashier PIN with Argon2id in standard PHC string format.
 */
export async function hashPinArgon2id(pin: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const argon2idAsync = await getArgon2idAsync();
  const derived = await argon2idAsync(Buffer.from(pin, 'utf8'), salt, {
    m: ARGON2_M,
    t: ARGON2_T,
    p: ARGON2_P,
    dkLen: ARGON2_DKLEN,
    version: 0x13,
  });

  return `$argon2id$v=19$m=${ARGON2_M},t=${ARGON2_T},p=${ARGON2_P}$${toBase64NoPad(salt)}$${toBase64NoPad(derived)}`;
}

/**
 * Verify a 6-digit PIN against an Argon2id PHC hash (or legacy bcrypt hash).
 */
export async function verifyPinHash(pin: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;

  if (storedHash.startsWith('$argon2id$')) {
    const parts = storedHash.split('$');
    // ['', 'argon2id', 'v=19', 'm=...,t=...,p=...', '<salt>', '<hash>']
    if (parts.length !== 6) return false;

    const paramPairs = Object.fromEntries(
      parts[3].split(',').map((kv) => {
        const [k, v] = kv.split('=');
        return [k, parseInt(v, 10)];
      })
    );

    const m = paramPairs.m;
    const t = paramPairs.t;
    const p = paramPairs.p;
    if (!Number.isFinite(m) || !Number.isFinite(t) || !Number.isFinite(p)) {
      return false;
    }

    const salt = fromBase64NoPad(parts[4]);
    const expected = fromBase64NoPad(parts[5]);
    const argon2idAsync = await getArgon2idAsync();
    const derived = Buffer.from(
      await argon2idAsync(Buffer.from(pin, 'utf8'), salt, {
        m,
        t,
        p,
        dkLen: expected.length,
        version: 0x13,
      })
    );

    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$') || storedHash.startsWith('$2y$')) {
    return bcrypt.compare(pin, storedHash);
  }

  return false;
}
