import { Router, Request, Response, NextFunction } from 'express';
import swaggerUi from 'swagger-ui-express';
import { UserRole } from '@prisma/client';
import { openApiSpec } from '../docs/openapi';
import { env } from '../config/env';
import { authenticate } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/role.middleware';
import { ApiResponse } from '../utils/api-response';

const router = Router();
const requireSuperAdmin = requireRole(UserRole.SUPER_ADMIN);

/**
 * Protects Swagger UI and OpenAPI JSON in production:
 * - Disabled (404) by default when NODE_ENV=production unless ENABLE_API_DOCS=true.
 * - When explicitly enabled in production, strictly requires SUPER_ADMIN authentication.
 * - Preserved publicly in development and test.
 */
const guardDocsAccess = (req: Request, res: Response, next: NextFunction): void => {
  if (env.NODE_ENV !== 'production') {
    next();
    return;
  }

  if (!env.ENABLE_API_DOCS) {
    ApiResponse.error(res, 'Not found', 404);
    return;
  }

  void authenticate(req, res, (authErr?: unknown) => {
    if (authErr) {
      next(authErr);
      return;
    }
    requireSuperAdmin(req, res, next);
  });
};

router.use(guardDocsAccess);

// GET /api/docs/openapi.json - Raw OpenAPI 3.0 specification
router.get('/openapi.json', (_req: Request, res: Response) => {
  res.json(openApiSpec);
});

// GET /api/docs - Interactive Swagger UI
router.use('/', swaggerUi.serve, swaggerUi.setup(openApiSpec));

export default router;
