require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const readline = require('readline');

const prisma = new PrismaClient();

async function main() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  const password = await new Promise(resolve => {
    rl.question('Enter the same Super Admin password: ', resolve);
  });

  rl.close();

  const user = await prisma.user.findUnique({
    where: { email: 'admin@eyu.com' }
  });

  if (!user) {
    console.log('RESULT: ADMIN_NOT_FOUND_IN_THIS_DATABASE');
    return;
  }

  console.log('Account found:', user.email);
  console.log('Role:', user.role);
  console.log('Active:', user.isActive);
  console.log('Deleted:', user.deletedAt !== null);
  console.log('Password hash exists:', Boolean(user.passwordHash));

  const matches = user.passwordHash
    ? await bcrypt.compare(password, user.passwordHash)
    : false;

  console.log('PASSWORD_MATCH:', matches);
}

main()
  .catch(error => {
    console.error('VERIFICATION_ERROR:', error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
