import { prisma } from './lib/prisma';
import { hashPassword } from './lib/adminAuth';

async function main() {
  const rawUsername = process.argv[2];
  const rawPassword = process.argv[3];

  const username = (rawUsername || '').trim().toLowerCase();
  const password = rawPassword || '';

  if (username.length < 3 || !/^[a-zA-Z0-9._@-]+$/.test(username)) {
    console.error('Uso: node dist/reset-admin.js <usuario> <nova_senha>');
    console.error('O usuário deve ter ao menos 3 caracteres (letras, números e . _ @ -).');
    process.exit(1);
  }

  if (password.length < 8) {
    console.error('Uso: node dist/reset-admin.js <usuario> <nova_senha>');
    console.error('A nova senha deve ter ao menos 8 caracteres.');
    process.exit(1);
  }

  const passwordHash = await hashPassword(password);
  const existing = await prisma.adminUser.findFirst();

  if (existing) {
    await prisma.adminUser.update({
      where: { id: existing.id },
      data: {
        username,
        passwordHash,
        tokenVersion: { increment: 1 },
      },
    });
    console.log(`[KeyGuard] Administrador atualizado com sucesso: ${username} (sessões antigas invalidadas).`);
  } else {
    await prisma.adminUser.create({
      data: {
        username,
        passwordHash,
      },
    });
    console.log(`[KeyGuard] Administrador criado com sucesso: ${username}`);
  }
}

main()
  .catch((err) => {
    console.error('[KeyGuard] Erro ao redefinir administrador:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
