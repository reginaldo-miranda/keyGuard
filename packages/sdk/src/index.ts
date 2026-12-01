import os from 'os';
import { importSPKI, jwtVerify, type KeyLike } from 'jose';
import { getHardwareId } from './hardware';

export { getHardwareId } from './hardware';

export interface StorageAdapter {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
  removeItem(key: string): Promise<void> | void;
}

export interface KeyGuardConfig {
  apiUrl: string;
  productSlug: string;
  publicKeyPem: string;
  storage: StorageAdapter;
}

export interface VerifiedLicense {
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

export class KeyGuardClient {
  private config: KeyGuardConfig;
  private publicKey: KeyLike | null = null;
  private currentLicense: VerifiedLicense | null = null;

  constructor(config: KeyGuardConfig) {
    this.config = {
      ...config,
      apiUrl: config.apiUrl.replace(/\/+$/, ''),
    };
  }

  private get tokenKey() {
    return `keyguard_token_${this.config.productSlug}`;
  }

  private get lastSeenKey() {
    return `keyguard_last_seen_${this.config.productSlug}`;
  }

  private async getPublicKey(): Promise<KeyLike> {
    if (!this.publicKey) {
      this.publicKey = await importSPKI(this.config.publicKeyPem, 'EdDSA');
    }
    return this.publicKey;
  }

  async verifyOfflineToken(token: string): Promise<VerifiedLicense> {
    const key = await this.getPublicKey();
    const { payload } = await jwtVerify(token, key, {
      issuer: 'keyguard',
      algorithms: ['EdDSA'],
    });

    const data = payload as unknown as VerifiedLicense;
    const hwId = getHardwareId();

    if (data.hardwareId !== hwId) {
      throw new Error('Licença vinculada a outro computador.');
    }

    if (!Array.isArray(data.products) || !data.products.includes(this.config.productSlug)) {
      throw new Error(`Licença não autorizada para o produto ${this.config.productSlug}.`);
    }

    const now = Date.now();
    const lastSeenRaw = await this.config.storage.getItem(this.lastSeenKey);
    if (lastSeenRaw && now < Number(lastSeenRaw) - 60_000) {
      throw new Error('Alteração de relógio detectada. Conecte-se à internet para revalidar.');
    }
    await this.config.storage.setItem(this.lastSeenKey, String(now));

    if (data.expiresAt && now > new Date(data.expiresAt).getTime()) {
      throw new Error('Licença expirada.');
    }

    if (now > new Date(data.offlineUntil).getTime()) {
      throw new Error('Período offline expirado. Conecte-se à internet para validar.');
    }

    this.currentLicense = data;
    return data;
  }

  async init(): Promise<{ valid: boolean; license?: VerifiedLicense; error?: string }> {
    const savedToken = await this.config.storage.getItem(this.tokenKey);
    if (!savedToken) {
      return { valid: false, error: 'Nenhuma licença ativada.' };
    }

    try {
      const license = await this.verifyOfflineToken(savedToken);
      // Heartbeat silencioso em segundo plano para renovar janela offline
      this.validate(license.licenseKey).catch(() => {});
      return { valid: true, license };
    } catch (err: any) {
      return { valid: false, error: err?.message || 'Licença inválida.' };
    }
  }

  async startTrial(customerEmail?: string): Promise<VerifiedLicense> {
    const res = await fetch(`${this.config.apiUrl}/v1/trials/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productSlug: this.config.productSlug,
        hardwareId: getHardwareId(),
        machineName: os.hostname(),
        os: `${os.platform()} ${os.release()}`,
        customerEmail,
      }),
    });
    const json = (await res.json()) as { token?: string; error?: string };
    if (!res.ok || !json.token) {
      throw new Error(json.error || 'Não foi possível iniciar o trial.');
    }
    await this.config.storage.setItem(this.tokenKey, json.token);
    return this.verifyOfflineToken(json.token);
  }

  async activate(licenseKey: string): Promise<VerifiedLicense> {
    const res = await fetch(`${this.config.apiUrl}/v1/licenses/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        licenseKey,
        productSlug: this.config.productSlug,
        hardwareId: getHardwareId(),
        machineName: os.hostname(),
        os: `${os.platform()} ${os.release()}`,
      }),
    });
    const json = (await res.json()) as { token?: string; error?: string };
    if (!res.ok || !json.token) {
      throw new Error(json.error || 'Falha ao ativar licença.');
    }
    await this.config.storage.setItem(this.tokenKey, json.token);
    return this.verifyOfflineToken(json.token);
  }

  async validate(licenseKey?: string): Promise<VerifiedLicense> {
    const key = licenseKey || this.currentLicense?.licenseKey;
    if (!key) throw new Error('Nenhuma chave informada.');

    const res = await fetch(`${this.config.apiUrl}/v1/licenses/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        licenseKey: key,
        productSlug: this.config.productSlug,
        hardwareId: getHardwareId(),
      }),
    });
    const json = (await res.json()) as { token?: string; error?: string };
    if (!res.ok || !json.token) {
      throw new Error(json.error || 'Falha na validação online.');
    }
    await this.config.storage.setItem(this.tokenKey, json.token);
    return this.verifyOfflineToken(json.token);
  }

  async deactivate(): Promise<void> {
    const key = this.currentLicense?.licenseKey;
    if (key) {
      await fetch(`${this.config.apiUrl}/v1/licenses/deactivate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          licenseKey: key,
          productSlug: this.config.productSlug,
          hardwareId: getHardwareId(),
        }),
      });
    }
    await this.config.storage.removeItem(this.tokenKey);
    this.currentLicense = null;
  }

  hasFeature(feature: string): boolean {
    return Boolean(this.currentLicense?.features?.includes(feature));
  }

  getLicense(): VerifiedLicense | null {
    return this.currentLicense;
  }
}
