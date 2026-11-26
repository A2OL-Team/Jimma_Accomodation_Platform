import { Router, Request, Response } from 'express';
import swaggerUi from 'swagger-ui-express';
import { openApiSpec } from '../docs/openapi';

const router = Router();

// GET /api/docs/openapi.json - Raw OpenAPI 3.0 specification
router.get('/openapi.json', (_req: Request, res: Response) => {
  res.json(openApiSpec);
});

// GET /api/docs - Interactive Swagger UI
router.use('/', swaggerUi.serve, swaggerUi.setup(openApiSpec));

export default router;
