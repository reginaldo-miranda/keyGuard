import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { prisma } from './prisma';

function getEncryptionKey(): Buffer {
  const raw = process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_API_KEY;
  if (!raw) {
    throw new Error('Missing ADMIN_SESSION_SECRET or ADMIN_API_KEY for email encryption');
  }
  return crypto.createHash('sha256').update(`keyguard-email-secret:${raw}`).digest();
}

export function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `gcm$${iv.toString('hex')}$${tag.toString('hex')}$${encrypted.toString('hex')}`;
}

export function decryptSecret(stored: string): string {
  if (!stored) return '';
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'gcm') {
    throw new Error('Formato de segredo criptografado inválido.');
  }
  const [, ivHex, tagHex, dataHex] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  const encrypted = Buffer.from(dataHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

export function hashResetCode(code: string): string {
  return crypto
    .createHmac('sha256', getEncryptionKey())
    .update(`reset-code:${code}`)
    .digest('hex');
}

export function verifyResetCode(code: string, storedHash: string): boolean {
  const computed = Buffer.from(hashResetCode(code), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  if (computed.length !== stored.length) return false;
  return crypto.timingSafeEqual(computed, stored);
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.length <= 2 ? local[0] || '' : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface PublicEmailConfig {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  hasPassword: boolean;
  fromName: string;
  fromEmail: string;
  recoveryEmail: string;
}

export async function getRawEmailConfig() {
  return prisma.emailConfig.findUnique({ where: { id: 'default' } });
}

export async function getPublicEmailConfig(): Promise<PublicEmailConfig> {
  const cfg = await getRawEmailConfig();
  if (!cfg) {
    return {
      enabled: false,
      host: '',
      port: 587,
      secure: false,
      username: '',
      hasPassword: false,
      fromName: 'KeyGuard',
      fromEmail: '',
      recoveryEmail: '',
    };
  }
  return {
    enabled: cfg.enabled,
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    username: cfg.username,
    hasPassword: Boolean(cfg.passwordEnc),
    fromName: cfg.fromName,
    fromEmail: cfg.fromEmail,
    recoveryEmail: cfg.recoveryEmail,
  };
}

export interface SendEmailResult {
  sent: boolean;
  reason?: string;
}

export async function sendEmail(opts: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<SendEmailResult> {
  const cfg = await getRawEmailConfig();
  if (!cfg || !cfg.enabled || !cfg.host || !cfg.fromEmail) {
    return {
      sent: false,
      reason: 'Envio de e-mail (SMTP) não configurado ou desativado.',
    };
  }

  try {
    const pass = cfg.passwordEnc ? decryptSecret(cfg.passwordEnc) : '';
    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: cfg.username ? { user: cfg.username, pass } : undefined,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });

    const cleanName = cfg.fromName.replace(/["\r\n]/g, '').trim();
    const from = cleanName ? `"${cleanName}" <${cfg.fromEmail}>` : cfg.fromEmail;

    await transporter.sendMail({
      from,
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });

    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      reason: err instanceof Error ? err.message : 'Erro ao enviar e-mail.',
    };
  }
}

export async function sendTestEmail(to: string): Promise<SendEmailResult> {
  const subject = 'KeyGuard — Teste de configuração SMTP';
  const text =
    'Este é um e-mail de teste do KeyGuard.\n\nSua configuração SMTP está funcionando corretamente!';
  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0b0f17;color:#e5e7eb;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#60a5fa;">KeyGuard — Teste SMTP</h2>
      <p style="margin:0 0 12px;line-height:1.5;">Este é um e-mail de teste enviado pelo painel <strong>KeyGuard</strong>.</p>
      <p style="margin:0;color:#34d399;font-weight:600;">Sua configuração SMTP está funcionando corretamente!</p>
    </div>
  `;
  return sendEmail({ to, subject, text, html });
}

export async function sendPasswordResetCodeEmail(opts: {
  to: string;
  username: string;
  code: string;
}): Promise<SendEmailResult> {
  const subject = 'KeyGuard — Código para redefinir sua senha';
  const safeUser = escapeHtml(opts.username);
  const safeCode = escapeHtml(opts.code);
  const text = [
    `Olá, ${opts.username}!`,
    '',
    'Recebemos uma solicitação para redefinir a senha do painel KeyGuard Admin.',
    '',
    `Seu código de verificação é: ${opts.code}`,
    '',
    'Este código é válido por 15 minutos.',
    'Se você não fez esta solicitação, ignore este e-mail.',
  ].join('\n');

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0b0f17;color:#e5e7eb;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#60a5fa;">Redefinição de senha — KeyGuard</h2>
      <p style="margin:0 0 12px;line-height:1.5;">Olá, <strong>${safeUser}</strong>.</p>
      <p style="margin:0 0 16px;line-height:1.5;">Use o código abaixo para definir uma nova senha no painel KeyGuard Admin:</p>
      <div style="background:#131a26;border:1px solid #243044;border-radius:10px;padding:16px;text-align:center;font-size:32px;font-weight:700;letter-spacing:8px;color:#f9fafb;margin-bottom:16px;">
        ${safeCode}
      </div>
      <p style="margin:0 0 8px;font-size:14px;color:#9ca3af;">Este código expira em <strong>15 minutos</strong>.</p>
      <p style="margin:0;font-size:13px;color:#6b7280;">Se você não solicitou a troca de senha, pode ignorar este e-mail.</p>
    </div>
  `;

  return sendEmail({ to: opts.to, subject, text, html });
}

export async function sendLicenseEmail(opts: {
  to: string;
  customerName?: string | null;
  licenseKey: string;
  planName: string;
  products: string[];
  expiresAt?: Date | null;
  maxActivations: number;
}): Promise<SendEmailResult> {
  const greetingName = opts.customerName?.trim() || 'cliente';
  const safeName = escapeHtml(greetingName);
  const safeKey = escapeHtml(opts.licenseKey);
  const safePlan = escapeHtml(opts.planName);
  const productsLabel = opts.products.length > 0 ? opts.products.join(', ') : '—';
  const safeProducts = escapeHtml(productsLabel);
  const expiresLabel = opts.expiresAt
    ? opts.expiresAt.toLocaleDateString('pt-BR')
    : 'Sem vencimento definido';
  const safeExpires = escapeHtml(expiresLabel);

  const subject = `Sua chave de licença — ${opts.planName}`;
  const text = [
    `Olá, ${greetingName}!`,
    '',
    'Sua licença foi emitida com sucesso.',
    '',
    `Chave de licença: ${opts.licenseKey}`,
    `Plano: ${opts.planName}`,
    `Produtos incluídos: ${productsLabel}`,
    `Limite de máquinas: ${opts.maxActivations}`,
    `Validade: ${expiresLabel}`,
    '',
    'Guarde esta chave em local seguro para ativar seu aplicativo.',
  ].join('\n');

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#0b0f17;color:#e5e7eb;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#60a5fa;">Sua licença KeyGuard</h2>
      <p style="margin:0 0 12px;line-height:1.5;">Olá, <strong>${safeName}</strong>!</p>
      <p style="margin:0 0 16px;line-height:1.5;">Sua licença foi emitida com sucesso. Use a chave abaixo para ativar seu sistema:</p>
      <div style="background:#131a26;border:1px solid #243044;border-radius:10px;padding:16px;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:20px;font-weight:700;letter-spacing:1px;color:#60a5fa;margin-bottom:18px;">
        ${safeKey}
      </div>
      <div style="background:#131a26;border:1px solid #243044;border-radius:10px;padding:14px 16px;font-size:14px;line-height:1.7;">
        <div><strong>Plano:</strong> ${safePlan}</div>
        <div><strong>Produtos:</strong> ${safeProducts}</div>
        <div><strong>Limite de máquinas:</strong> ${opts.maxActivations}</div>
        <div><strong>Validade:</strong> ${safeExpires}</div>
      </div>
      <p style="margin:16px 0 0;font-size:13px;color:#9ca3af;">Guarde esta chave em local seguro.</p>
    </div>
  `;

  return sendEmail({ to: opts.to, subject, text, html });
}

export async function sendLicenseRequestSupportEmail(opts: {
  to: string;
  productSlug: string;
  productName: string;
  companyName: string;
  contactEmail?: string;
  contactPhone?: string;
  notes?: string;
  hardwareId: string;
  machineName?: string;
  os?: string;
}): Promise<SendEmailResult> {
  const safeProduct = escapeHtml(opts.productName);
  const safeSlug = escapeHtml(opts.productSlug);
  const safeCompany = escapeHtml(opts.companyName);
  const safeEmail = escapeHtml(opts.contactEmail || '—');
  const safePhone = escapeHtml(opts.contactPhone || '—');
  const safeNotes = escapeHtml(opts.notes || '');
  const safeHw = escapeHtml(opts.hardwareId);
  const safeMachine = escapeHtml(opts.machineName || '—');
  const safeOs = escapeHtml(opts.os || '—');

  const subject = `KeyGuard — Pedido de licença (${opts.productName}) — ${opts.companyName}`;
  const textLines = [
    `Novo pedido de licença recebido pelo KeyGuard.`,
    '',
    `Produto: ${opts.productName} (${opts.productSlug})`,
    `Empresa / Cliente: ${opts.companyName}`,
    `E-mail: ${opts.contactEmail || '—'}`,
    `Telefone / WhatsApp: ${opts.contactPhone || '—'}`,
    ...(opts.notes ? [`Observações: ${opts.notes}`] : []),
    '',
    `Máquina: ${opts.machineName || '—'}`,
    `Sistema Operacional: ${opts.os || '—'}`,
    `Hardware ID: ${opts.hardwareId}`,
    '',
    'Gere a licença no painel KeyGuard Admin e envie o código KG-... para o cliente.',
  ];

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#0b0f17;color:#e5e7eb;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#60a5fa;">Novo pedido de licença</h2>
      <p style="margin:0 0 16px;line-height:1.5;">Um cliente solicitou ativação para <strong>${safeProduct}</strong>.</p>
      <div style="background:#131a26;border:1px solid #243044;border-radius:10px;padding:14px 16px;font-size:14px;line-height:1.7;margin-bottom:14px;">
        <div><strong>Produto:</strong> ${safeProduct} (<code>${safeSlug}</code>)</div>
        <div><strong>Empresa / Cliente:</strong> ${safeCompany}</div>
        <div><strong>E-mail:</strong> ${safeEmail}</div>
        <div><strong>Telefone / WhatsApp:</strong> ${safePhone}</div>
        ${safeNotes ? `<div><strong>Observações:</strong> ${safeNotes}</div>` : ''}
      </div>
      <div style="background:#131a26;border:1px solid #243044;border-radius:10px;padding:12px 16px;font-size:13px;color:#9ca3af;line-height:1.6;">
        <div><strong>Máquina:</strong> ${safeMachine}</div>
        <div><strong>SO:</strong> ${safeOs}</div>
        <div><strong>Hardware ID:</strong> <code>${safeHw}</code></div>
      </div>
      <p style="margin:16px 0 0;font-size:13px;color:#9ca3af;">Gere a licença no painel KeyGuard Admin para enviar o código <code>KG-...</code> ao cliente.</p>
    </div>
  `;

  return sendEmail({ to: opts.to, subject, text: textLines.join('\n'), html });
}
