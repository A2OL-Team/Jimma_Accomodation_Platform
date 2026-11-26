
require('dotenv').config({ path: '.env.test' });

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl || !databaseUrl.includes('/jimma_accommodation_test_db')) {
    throw new Error('SAFETY STOP: Not connected to the expected test database.');
  }

  const reservations = await prisma.reservation.findMany({
    where: {
      id: { in: [29, 30, 31, 32, 33, 34, 35] },
      hotelId: 20,
    },
    include: {
      allocations: true,
      payments: true,
    },
    orderBy: { id: 'asc' },
  });

  console.log('DATABASE: jimma_accommodation_test_db');
  console.log('RESERVATIONS FOUND:', reservations.length);
  console.log(JSON.stringify(reservations, null, 2));
}

main()
  .catch((error) => {
    console.error('VERIFICATION FAILED:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
