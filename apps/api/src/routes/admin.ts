import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { generateLicenseKey } from '../lib/crypto';
import {
  hashPassword,
  signAdminSession,
  verifyAdminSession,
  verifyPassword,
} from '../lib/adminAuth';

function getActor(request: FastifyRequest): string {
  const header = request.headers['x-admin-actor'];
  if (typeof header === 'string' && header.trim().length > 0) {
    return header.trim();
  }
  return 'admin';
}

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Informe o usuário.'),
  password: z.string().min(1, 'Informe a senha.'),
});

const verifySchema = z.object({
  token: z.string().min(1),
});

const updateCredentialsSchema = z.object({
  token: z.string().min(1),
  currentPassword: z.string().min(1, 'Informe a senha atual.'),
  newUsername: z
    .string()
    .trim()
    .min(3, 'Usuário deve ter ao menos 3 caracteres.')
    .max(50, 'Usuário deve ter no máximo 50 caracteres.')
    .regex(/^[a-zA-Z0-9._@-]+$/, 'Usuário só pode conter letras, números e . _ @ -')
    .optional(),
  newPassword: z
    .string()
    .min(8, 'Nova senha deve ter ao menos 8 caracteres.')
    .max(128, 'Nova senha deve ter no máximo 128 caracteres.')
    .optional(),
});

const createProductSchema = z.object({
  slug: z.string().min(2).regex(/^[a-z0-9-]+$/),
  name: z.string().min(2),
  description: z.string().optional(),
});

const createPlanSchema = z.object({
  slug: z.string().min(2).regex(/^[a-z0-9-]+$/),
  name: z.string().min(2),
  maxActivations: z.number().int().min(1).default(2),
  offlineGraceDays: z.number().int().min(0).default(7),
  trialDays: z.number().int().min(1).default(7),
  features: z.array(z.string()).default([]),
  productIds: z.array(z.string()).min(1),
});

const createLicenseSchema = z.object({
  customerEmail: z.string().email(),
  customerName: z.string().optional(),
  planId: z.string().min(1),
  status: z.enum(['ACTIVE', 'TRIAL', 'PAST_DUE', 'REVOKED', 'EXPIRED']).default('ACTIVE'),
  daysValid: z.number().int().min(1).optional(),
});

const updateLicenseSchema = z.object({
  status: z.enum(['ACTIVE', 'TRIAL', 'PAST_DUE', 'REVOKED', 'EXPIRED']).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  planId: z.string().optional(),
});

export async function adminRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (request, reply) => {
    const adminKey = process.env.ADMIN_API_KEY;
    const provided = request.headers['x-admin-key'];
    if (!adminKey || provided !== adminKey) {
      return reply.code(401).send({ error: 'Não autorizado.' });
    }
  });

  app.post('/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Dados inválidos.',
      });
    }

    const { username, password } = parsed.data;
    const user = await prisma.adminUser.findUnique({
      where: { username: username.toLowerCase() },
    });

    const valid = user ? await verifyPassword(password, user.passwordHash) : false;
    if (!user || !valid) {
      return reply.code(401).send({ error: 'Usuário ou senha inválidos.' });
    }

    const token = await signAdminSession({
      sub: user.id,
      username: user.username,
      ver: user.tokenVersion,
    });

    await prisma.auditLog.create({
      data: {
        action: 'ADMIN_LOGIN',
        actor: user.username,
      },
    });

    return {
      token,
      user: { id: user.id, username: user.username },
    };
  });

  app.post('/auth/verify', async (request, reply) => {
    const parsed = verifySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(401).send({ valid: false });
    }

    const payload = await verifyAdminSession(parsed.data.token);
    if (!payload) {
      return reply.code(401).send({ valid: false });
    }

    const user = await prisma.adminUser.findUnique({
      where: { id: payload.sub },
    });

    if (!user || user.tokenVersion !== payload.ver) {
      return reply.code(401).send({ valid: false });
    }

    return {
      valid: true,
      user: { id: user.id, username: user.username },
    };
  });

  app.patch('/auth/credentials', async (request, reply) => {
    const parsed = updateCredentialsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Dados inválidos.',
      });
    }

    const { token, currentPassword, newUsername, newPassword } = parsed.data;
    const payload = await verifyAdminSession(token);
    if (!payload) {
      return reply.code(401).send({ error: 'Sessão inválida ou expirada.' });
    }

    const user = await prisma.adminUser.findUnique({
      where: { id: payload.sub },
    });
    if (!user || user.tokenVersion !== payload.ver) {
      return reply.code(401).send({ error: 'Sessão inválida ou expirada.' });
    }

    const currentValid = await verifyPassword(currentPassword, user.passwordHash);
    if (!currentValid) {
      return reply.code(400).send({ error: 'Senha atual incorreta.' });
    }

    const targetUsername = newUsername ? newUsername.toLowerCase() : user.username;
    const usernameChanged = targetUsername !== user.username;
    const passwordChanged = Boolean(newPassword);

    if (!usernameChanged && !passwordChanged) {
      return reply.code(400).send({ error: 'Informe um novo usuário ou uma nova senha.' });
    }

    if (usernameChanged) {
      const conflict = await prisma.adminUser.findUnique({
        where: { username: targetUsername },
      });
      if (conflict && conflict.id !== user.id) {
        return reply.code(409).send({ error: 'Este usuário já está em uso.' });
      }
    }

    const updated = await prisma.adminUser.update({
      where: { id: user.id },
      data: {
        username: targetUsername,
        ...(newPassword ? { passwordHash: await hashPassword(newPassword) } : {}),
        tokenVersion: { increment: 1 },
      },
    });

    const newToken = await signAdminSession({
      sub: updated.id,
      username: updated.username,
      ver: updated.tokenVersion,
    });

    await prisma.auditLog.create({
      data: {
        action: 'ADMIN_CREDENTIALS_UPDATED',
        actor: updated.username,
        details: { usernameChanged, passwordChanged },
      },
    });

    return {
      token: newToken,
      user: { id: updated.id, username: updated.username },
    };
  });

  app.get('/overview', async () => {
    const [totalLicenses, activeLicenses, trialLicenses, totalActivations, totalProducts] =
      await Promise.all([
        prisma.license.count(),
        prisma.license.count({ where: { status: 'ACTIVE' } }),
        prisma.license.count({ where: { status: 'TRIAL' } }),
        prisma.activation.count(),
        prisma.product.count(),
      ]);

    return {
      totalLicenses,
      activeLicenses,
      trialLicenses,
      totalActivations,
      totalProducts,
    };
  });

  app.get('/products', async () => {
    return prisma.product.findMany({
      orderBy: { createdAt: 'asc' },
      include: { _count: { select: { activations: true, plans: true } } },
    });
  });

  app.post('/products', async (request, reply) => {
    const body = createProductSchema.parse(request.body);
    const product = await prisma.product.create({ data: body });
    return reply.code(201).send(product);
  });

  app.get('/plans', async () => {
    return prisma.plan.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        products: { include: { product: true } },
        _count: { select: { licenses: true } },
      },
    });
  });

  app.post('/plans', async (request, reply) => {
    const body = createPlanSchema.parse(request.body);
    const plan = await prisma.plan.create({
      data: {
        slug: body.slug,
        name: body.name,
        maxActivations: body.maxActivations,
        offlineGraceDays: body.offlineGraceDays,
        trialDays: body.trialDays,
        features: body.features,
        products: {
          create: body.productIds.map((productId) => ({ productId })),
        },
      },
      include: { products: { include: { product: true } } },
    });
    return reply.code(201).send(plan);
  });

  app.get('/licenses', async () => {
    return prisma.license.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        plan: { include: { products: { include: { product: true } } } },
        activations: { include: { product: true } },
      },
    });
  });

  app.post('/licenses', async (request, reply) => {
    const body = createLicenseSchema.parse(request.body);
    const expiresAt = body.daysValid
      ? new Date(Date.now() + body.daysValid * 24 * 60 * 60 * 1000)
      : null;

    const license = await prisma.license.create({
      data: {
        key: generateLicenseKey('KG'),
        customerEmail: body.customerEmail,
        customerName: body.customerName,
        planId: body.planId,
        status: body.status,
        expiresAt,
      },
      include: {
        plan: true,
        activations: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        licenseId: license.id,
        action: 'LICENSE_CREATED_ADMIN',
        actor: getActor(request),
        details: { customerEmail: body.customerEmail, planId: body.planId },
      },
    });

    return reply.code(201).send(license);
  });

  app.patch('/licenses/:id', async (request) => {
    const { id } = request.params as { id: string };
    const body = updateLicenseSchema.parse(request.body);

    const updated = await prisma.license.update({
      where: { id },
      data: {
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.planId !== undefined ? { planId: body.planId } : {}),
        ...(body.expiresAt !== undefined
          ? { expiresAt: body.expiresAt ? new Date(body.expiresAt) : null }
          : {}),
      },
    });

    await prisma.auditLog.create({
      data: {
        licenseId: id,
        action: 'LICENSE_UPDATED_ADMIN',
        actor: getActor(request),
        details: body,
      },
    });

    return updated;
  });

  app.delete('/activations/:id', async (request) => {
    const { id } = request.params as { id: string };
    const activation = await prisma.activation.delete({ where: { id } });

    await prisma.auditLog.create({
      data: {
        licenseId: activation.licenseId,
        action: 'ACTIVATION_REVOKED_ADMIN',
        actor: getActor(request),
        details: { hardwareId: activation.hardwareId },
      },
    });

    return { ok: true };
  });

  app.get('/logs', async () => {
    return prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  });
}
