import type { FastifyInstance } from 'fastify';
import { prisma } from '../lib/prisma';
import { generateLicenseKey } from '../lib/crypto';
import { getRawEmailConfig, sendLicenseEmail } from '../lib/mailer';

type NormalizedAction = 'activate_or_renew' | 'mark_past_due' | 'revoke' | 'ignore';

interface NormalizedWebhook {
  eventId: string;
  eventType: string;
  action: NormalizedAction;
  customerEmail?: string;
  customerName?: string;
  externalCustomerId?: string;
  externalSubscriptionId?: string;
  planSlug?: string;
  daysToAdd?: number;
}

async function processNormalizedWebhook(
  provider: string,
  normalized: NormalizedWebhook,
  rawPayload: unknown
) {
  const existing = await prisma.webhookEvent.findUnique({
    where: { provider_eventId: { provider, eventId: normalized.eventId } },
  });
  if (existing) {
    return { ok: true, idempotent: true };
  }

  let createdLicenseForEmail: {
    id: string;
    to: string;
    customerName?: string | null;
    licenseKey: string;
    planName: string;
    products: string[];
    expiresAt: Date | null;
    maxActivations: number;
  } | null = null;

  await prisma.$transaction(async (tx) => {
    await tx.webhookEvent.create({
      data: {
        provider,
        eventId: normalized.eventId,
        eventType: normalized.eventType,
        payload: rawPayload as object,
      },
    });

    if (normalized.action === 'ignore') return;

    const existingLicense = normalized.externalSubscriptionId
      ? await tx.license.findFirst({
          where: { externalSubscriptionId: normalized.externalSubscriptionId },
        })
      : null;

    if (normalized.action === 'activate_or_renew') {
      const days = normalized.daysToAdd ?? 30;
      const newExpiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

      if (existingLicense) {
        await tx.license.update({
          where: { id: existingLicense.id },
          data: { status: 'ACTIVE', expiresAt: newExpiresAt },
        });
        await tx.auditLog.create({
          data: {
            licenseId: existingLicense.id,
            action: 'WEBHOOK_RENEWED',
            actor: provider,
            details: { eventId: normalized.eventId },
          },
        });
      } else if (normalized.customerEmail) {
        const plan =
          (normalized.planSlug
            ? await tx.plan.findUnique({
                where: { slug: normalized.planSlug },
                include: { products: { include: { product: true } } },
              })
            : null) ||
          (await tx.plan.findFirst({
            include: { products: { include: { product: true } } },
          }));

        if (plan) {
          const created = await tx.license.create({
            data: {
              key: generateLicenseKey('KG'),
              customerEmail: normalized.customerEmail,
              customerName: normalized.customerName,
              planId: plan.id,
              status: 'ACTIVE',
              expiresAt: newExpiresAt,
              externalCustomerId: normalized.externalCustomerId,
              externalSubscriptionId: normalized.externalSubscriptionId,
            },
          });
          await tx.auditLog.create({
            data: {
              licenseId: created.id,
              action: 'WEBHOOK_LICENSE_CREATED',
              actor: provider,
              details: { eventId: normalized.eventId },
            },
          });
          createdLicenseForEmail = {
            id: created.id,
            to: created.customerEmail,
            customerName: created.customerName,
            licenseKey: created.key,
            planName: plan.name,
            products: plan.products.map((pp) => pp.product.name),
            expiresAt: created.expiresAt,
            maxActivations: plan.maxActivations,
          };
        }
      }
    } else if (existingLicense && normalized.action === 'mark_past_due') {
      await tx.license.update({
        where: { id: existingLicense.id },
        data: { status: 'PAST_DUE' },
      });
    } else if (existingLicense && normalized.action === 'revoke') {
      await tx.license.update({
        where: { id: existingLicense.id },
        data: { status: 'REVOKED' },
      });
    }
  });

  if (createdLicenseForEmail !== null) {
    const emailPayload: {
      id: string;
      to: string;
      customerName?: string | null;
      licenseKey: string;
      planName: string;
      products: string[];
      expiresAt: Date | null;
      maxActivations: number;
    } = createdLicenseForEmail;
    try {
      const cfg = await getRawEmailConfig();
      const result = await sendLicenseEmail({
        to: emailPayload.to,
        customerName: emailPayload.customerName,
        licenseKey: emailPayload.licenseKey,
        planName: emailPayload.planName,
        products: emailPayload.products,
        expiresAt: emailPayload.expiresAt,
        maxActivations: emailPayload.maxActivations,
      });
      if (result.sent) {
        await prisma.auditLog.create({
          data: {
            licenseId: emailPayload.id,
            action: 'WEBHOOK_LICENSE_EMAIL_SENT',
            actor: provider,
            details: { to: emailPayload.to },
          },
        });
      } else if (cfg?.enabled) {
        await prisma.auditLog.create({
          data: {
            licenseId: emailPayload.id,
            action: 'WEBHOOK_LICENSE_EMAIL_FAILED',
            actor: provider,
            details: { to: emailPayload.to, reason: result.reason },
          },
        });
      }
    } catch {
      // Nunca falhar o retorno do webhook por erro de e-mail.
    }
  }

  return { ok: true, idempotent: false };
}

export async function webhookRoutes(app: FastifyInstance) {
  // Adaptador Asaas (PIX / Boleto / Cartão / Assinaturas)
  app.post('/asaas', async (request, reply) => {
    const token = process.env.ASAAS_WEBHOOK_TOKEN;
    if (token && request.headers['asaas-access-token'] !== token) {
      return reply.code(401).send({ error: 'Invalid Asaas token' });
    }
    const body = (request.body || {}) as Record<string, any>;
    const event = String(body.event || 'UNKNOWN');
    const payment = body.payment || {};

    let action: NormalizedAction = 'ignore';
    if (event === 'PAYMENT_CONFIRMED' || event === 'PAYMENT_RECEIVED') {
      action = 'activate_or_renew';
    } else if (event === 'PAYMENT_OVERDUE') {
      action = 'mark_past_due';
    } else if (event === 'PAYMENT_REFUNDED' || event === 'SUBSCRIPTION_DELETED') {
      action = 'revoke';
    }

    return processNormalizedWebhook(
      'asaas',
      {
        eventId: String(body.id || `${event}:${payment.id || Date.now()}`),
        eventType: event,
        action,
        customerEmail: payment.customerEmail,
        externalCustomerId: payment.customer,
        externalSubscriptionId: payment.subscription || payment.id,
        planSlug: payment.externalReference,
      },
      body
    );
  });

  // Adaptador Mercado Pago
  app.post('/mercadopago', async (request) => {
    const body = (request.body || {}) as Record<string, any>;
    const eventType = String(body.type || body.action || 'unknown');
    const dataId = String(body.data?.id || body.id || Date.now());

    let action: NormalizedAction = 'ignore';
    if (eventType === 'payment' || eventType === 'subscription_preapproval') {
      action = body.action === 'payment.updated' || body.action === 'created' ? 'activate_or_renew' : 'ignore';
    }

    return processNormalizedWebhook(
      'mercadopago',
      {
        eventId: `${eventType}:${dataId}`,
        eventType,
        action,
        externalSubscriptionId: dataId,
        customerEmail: body.payer?.email,
      },
      body
    );
  });

  // Adaptador Stripe
  app.post('/stripe', async (request) => {
    const body = (request.body || {}) as Record<string, any>;
    const eventType = String(body.type || 'unknown');
    const obj = body.data?.object || {};

    let action: NormalizedAction = 'ignore';
    if (eventType === 'invoice.paid' || eventType === 'checkout.session.completed') {
      action = 'activate_or_renew';
    } else if (eventType === 'invoice.payment_failed') {
      action = 'mark_past_due';
    } else if (eventType === 'customer.subscription.deleted' || eventType === 'charge.refunded') {
      action = 'revoke';
    }

    return processNormalizedWebhook(
      'stripe',
      {
        eventId: String(body.id || `${eventType}:${Date.now()}`),
        eventType,
        action,
        customerEmail: obj.customer_email || obj.customer_details?.email,
        externalCustomerId: obj.customer,
        externalSubscriptionId: obj.subscription || obj.id,
        planSlug: obj.metadata?.planSlug,
      },
      body
    );
  });
}
