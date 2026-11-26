// read_reservations.js
// Read‑only script to fetch reservations 29‑35 and related allocation, payment, notification, audit data.
// Uses Prisma Client. Ensure NODE_ENV=production? Not needed for read‑only.

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const reservationIds = [29,30,31,32,33,34,35];
  // Fetch reservations with allocations and any related records.
  const reservations = await prisma.reservation.findMany({
    where: { id: { in: reservationIds } },
    include: {
      allocations: true,
      payments: true,
      notifications: true,
      auditEvents: true,
    },
  });
  console.log(JSON.stringify({ reservations }, null, 2));

  // Query foreign key metadata from information_schema.
  const fkInfo = await prisma.$queryRaw`
    SELECT 
      kcu.TABLE_NAME,
      kcu.COLUMN_NAME,
      rc.CONSTRAINT_NAME,
      kcu.REFERENCED_TABLE_NAME,
      kcu.REFERENCED_COLUMN_NAME,
      rc.DELETE_RULE
    FROM information_schema.KEY_COLUMN_USAGE kcu
    JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
      ON kcu.CONSTRAINT_NAME = rc.CONSTRAINT_NAME
      AND kcu.CONSTRAINT_SCHEMA = rc.CONSTRAINT_SCHEMA
    WHERE kcu.REFERENCED_TABLE_NAME = 'Reservation'
      AND kcu.REFERENCED_TABLE_SCHEMA = (SELECT DATABASE())
    ORDER BY kcu.TABLE_NAME;
  `;
  console.log('FK_INFO_START');
  console.log(JSON.stringify(fkInfo, null, 2));
  console.log('FK_INFO_END');
}

main()
  .catch(e => {
    console.error('Error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
