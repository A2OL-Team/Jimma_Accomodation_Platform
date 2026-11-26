import { PrismaClient } from '@prisma/client';
(async () => {
  const prisma = new PrismaClient();
  try {
    const result = await prisma.$queryRaw`SELECT DATABASE();`;
    const dbName = result[0][Object.keys(result[0])[0]];
    console.log('DB_NAME:', dbName);
  } finally {
    await prisma.$disconnect();
  }
})();
