require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });

const { PrismaClient, UserRole } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  const email = (process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;

  if (!email || !password) {
    throw new Error('ADMIN_EMAIL_OR_PASSWORD_MISSING');
  }

  if (password.length < 12) {
    throw new Error('PASSWORD_MUST_BE_AT_LEAST_12_CHARACTERS');
  }

  const databases = await prisma.$queryRaw`SELECT DATABASE() AS databaseName`;
  const databaseName = databases[0]?.databaseName;

  console.log('Connected database:', databaseName);

  if (databaseName !== 'jimma_accommodation_db') {
    throw new Error('WRONG_DATABASE: Refusing to create administrator');
  }

  const existingAdmin = await prisma.user.count({
    where: {
      role: UserRole.SUPER_ADMIN,
      deletedAt: null
    }
  });

  if (existingAdmin > 0) {
    throw new Error('SUPER_ADMIN_ALREADY_EXISTS');
  }

  const existingUser = await prisma.user.findUnique({
    where: { email }
  });

  if (existingUser) {
    throw new Error('EMAIL_ALREADY_EXISTS');
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      firstName: 'System',
      lastName: 'Administrator',
      role: UserRole.SUPER_ADMIN,
      isActive: true
    },
    select: {
      id: true,
      email: true,
      role: true,
      firstName: true,
      lastName: true,
      isActive: true,
      createdAt: true
    }
  });

  console.log('\nSUPER_ADMIN_CREATED_SUCCESSFULLY');
  console.log(JSON.stringify(user, null, 2));
}

main()
  .catch((error) => {
    console.error('\nBOOTSTRAP_FAILED:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
