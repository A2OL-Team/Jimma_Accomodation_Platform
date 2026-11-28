require('dotenv').config();
const { PrismaClient, UserRole } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  const email = 'admin@eyu.com';
  const password = process.env.ADMIN_RESET_PASSWORD;

  if (!password || password.length < 12) {
    throw new Error('Password must contain at least 12 characters');
  }

  const databases = await prisma.$queryRaw`SELECT DATABASE() AS databaseName`;

  if (databases[0]?.databaseName !== 'jimma_accommodation_db') {
    throw new Error('Wrong database. Password reset cancelled.');
  }

  const user = await prisma.user.findUnique({
    where: { email }
  });

  if (!user || user.role !== UserRole.SUPER_ADMIN || user.deletedAt !== null) {
    throw new Error('Active Super Admin account not found');
  }

  const passwordHash = await bcrypt.hash(password, 10);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash }
    }),
    prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() }
    })
  ]);

  console.log('SUPER_ADMIN_PASSWORD_RESET_SUCCESSFUL');
  console.log('Email:', email);
  console.log('Role:', user.role);
  console.log('Database:', databases[0].databaseName);
}

main()
  .catch(error => {
    console.error('PASSWORD_RESET_FAILED:', error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
