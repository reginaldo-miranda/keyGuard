import crypto from 'crypto';
import { promisify } from 'util';
import { SignJWT, jwtVerify } from 'jose';

const scryptAsync = promisify(crypto.scrypt);
const KEY_LENGTH = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = (await scryptAsync(password, salt, KEY_LENGTH)) as Buffer;
  return `scrypt$${salt}$${derivedKey.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, storedHex] = parts;
  if (!salt || !storedHex) {
    return false;
  }
  const storedBuf = Buffer.from(storedHex, 'hex');
  const derivedBuf = (await scryptAsync(password, salt, KEY_LENGTH)) as Buffer;
  if (storedBuf.length !== derivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(storedBuf, derivedBuf);
}

function getSessionSecret(): Uint8Array {
  const raw = process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_API_KEY;
  if (!raw) {
    throw new Error('Missing ADMIN_SESSION_SECRET or ADMIN_API_KEY for admin sessions');
  }
  return crypto.createHash('sha256').update(`keyguard-admin-session:${raw}`).digest();
}

export interface AdminSessionPayload {
  sub: string;
  username: string;
  ver: number;
}

export async function signAdminSession(payload: AdminSessionPayload): Promise<string> {
  return new SignJWT({ username: payload.username, ver: payload.ver })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(payload.sub)
    .setIssuer('keyguard-admin')
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getSessionSecret());
}

export async function verifyAdminSession(token: string): Promise<AdminSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSessionSecret(), {
      issuer: 'keyguard-admin',
    });
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.username !== 'string' ||
      typeof payload.ver !== 'number'
    ) {
      return null;
    }
    return {
      sub: payload.sub,
      username: payload.username,
      ver: payload.ver,
    };
  } catch {
    return null;
  }
}
