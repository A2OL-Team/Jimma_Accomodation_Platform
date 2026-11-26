import { app } from './app';
import { env } from './config/env';
import { disconnectPrisma } from './lib/prisma';
import { Server } from 'http';

let server: Server | null = null;

const startServer = (): void => {
  server = app.listen(env.PORT, () => {
    console.log(
      `🚀 Jimma Accommodation Platform Backend started in [${env.NODE_ENV}] mode on port ${env.PORT}`
    );
  });
};

const gracefulShutdown = async (signal: string): Promise<void> => {
  console.log(`\n🛑 Received ${signal}. Starting graceful shutdown...`);

  if (server) {
    server.close(async () => {
      console.log('HTTP server closed.');
      await disconnectPrisma();
      console.log('Prisma client disconnected.');
      process.exit(0);
    });

    // Force close after 10 seconds if hanging
    setTimeout(() => {
      console.error('Forced shutdown due to timeout.');
      process.exit(1);
    }, 10000);
  } else {
    await disconnectPrisma();
    process.exit(0);
  }
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  gracefulShutdown('uncaughtException');
});

// Start the server if not invoked in test mode
if (env.NODE_ENV !== 'test') {
  startServer();
}

export { server };
