import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { ApiResponse } from '../utils/api-response';

const router = Router();

/**
 * GET /api/health
 * Public health check reporting app status, version, timestamp, and database connectivity.
 */
router.get('/health', async (_req: Request, res: Response): Promise<void> => {
  let dbStatus: 'connected' | 'disconnected' = 'disconnected';

  try {
    // Perform a lightweight database query to check connectivity
    await prisma.$queryRaw`SELECT 1`;
    dbStatus = 'connected';
  } catch (error) {
    // Log privately without exposing database credentials or raw SQL errors to clients
    console.error('Database health check connectivity failure:', (error as Error).message);
    dbStatus = 'disconnected';
  }

  const isHealthy = dbStatus === 'connected';
  const statusCode = isHealthy ? 200 : 503;

  ApiResponse.success(
    res,
    {
      status: isHealthy ? 'healthy' : 'degraded',
      version: '1.0.0',
      database: dbStatus,
      uptime: process.uptime(),
    },
    isHealthy
      ? 'Jimma Accommodation Platform API is healthy'
      : 'Jimma Accommodation Platform API is experiencing degraded connectivity',
    statusCode
  );
});

export default router;
