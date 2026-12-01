import Fastify from 'fastify';
import cors from '@fastify/cors';
import { ensureInitialSeed } from './seed';
import { validatePublicKey } from './lib/crypto';
import { publicRoutes } from './routes/public';
import { adminRoutes } from './routes/admin';
import { webhookRoutes } from './routes/webhooks';

async function bootstrap() {
  const app = Fastify({ logger: true });

  await app.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  app.get('/health', async () => ({
    status: 'ok',
    service: 'keyguard-api',
    timestamp: new Date().toISOString(),
  }));

  await app.register(publicRoutes, { prefix: '/v1' });
  await app.register(adminRoutes, { prefix: '/v1/admin' });
  await app.register(webhookRoutes, { prefix: '/v1/webhooks' });

  await validatePublicKey();
  await ensureInitialSeed();

  const port = Number(process.env.PORT || 4000);
  await app.listen({ port, host: '0.0.0.0' });
}

bootstrap().catch((err) => {
  console.error('[KeyGuard] Fatal startup error:', err);
  process.exit(1);
});
