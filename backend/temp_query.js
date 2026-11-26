
require('dotenv').config({ path: '.env.test' });

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const reservations = await prisma.reservation.findMany({
    where: { hotelId: 20 },
    include: {
      allocations: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  console.log(JSON.stringify(reservations, null, 2));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
