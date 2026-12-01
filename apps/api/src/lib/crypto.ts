import crypto from 'crypto';
import { SignJWT, importPKCS8, importSPKI, type KeyLike } from 'jose';

let cachedPrivateKey: KeyLike | null = null;

function decodeBase64Pem(b64: string, envName: string): string {
  if (!b64) {
    throw new Error(`Missing required environment variable: ${envName}`);
  }
  return Buffer.from(b64, 'base64').toString('utf8');
}

async function getPrivateKey(): Promise<KeyLike> {
  if (!cachedPrivateKey) {
    const pem = decodeBase64Pem(
      process.env.ED25519_PRIVATE_KEY_B64 || '',
      'ED25519_PRIVATE_KEY_B64'
    );
    cachedPrivateKey = await importPKCS8(pem, 'EdDSA');
  }
  return cachedPrivateKey;
}

export function getPublicKeyPem(): string {
  return decodeBase64Pem(
    process.env.ED25519_PUBLIC_KEY_B64 || '',
    'ED25519_PUBLIC_KEY_B64'
  );
}

export async function validatePublicKey(): Promise<void> {
  const pem = getPublicKeyPem();
  await importSPKI(pem, 'EdDSA');
}

export interface LicenseTokenPayload {
  licenseId: string;
  licenseKey: string;
  plan: string;
  status: string;
  products: string[];
  features: string[];
  hardwareId: string;
  expiresAt: string | null;
  offlineUntil: string;
  issuedAt: string;
}

export async function signLicenseToken(payload: LicenseTokenPayload): Promise<string> {
  const privateKey = await getPrivateKey();
  return new SignJWT(payload as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT' })
    .setIssuedAt()
    .setSubject(payload.licenseId)
    .setIssuer('keyguard')
    .sign(privateKey);
}

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateLicenseKey(prefix = 'KG'): string {
  const segments: string[] = [];
  for (let s = 0; s < 4; s++) {
    let seg = '';
    for (let i = 0; i < 4; i++) {
      seg += KEY_ALPHABET[crypto.randomInt(0, KEY_ALPHABET.length)];
    }
    segments.push(seg);
  }
  return `${prefix}-${segments.join('-')}`;
}
