import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { apiRateLimiter, noSqlSanitizeMiddleware } from './middleware/security.ts';
import { db } from './db/store.ts';
import authRoutes from './routes/auth.ts';
import billingRoutes from './routes/billing.ts';
import employeeRoutes from './routes/employees.ts';
import observabilityRoutes from './routes/observability.ts';
import rbacRoutes from './routes/rbac.ts';
import superAdminRoutes from './routes/superadmin.ts';
import tenantRoutes from './routes/tenant.ts';

export function getAllowedOrigins(): string[] {
  const configured = (process.env.CORS_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (process.env.APP_URL) {
    configured.push(process.env.APP_URL.trim());
  }
  return Array.from(new Set(configured));
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers via Helmet (frameguard disabled so preview iframe works cleanly)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  const allowedOrigins = getAllowedOrigins();
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin) || origin.includes('localhost') || origin.endsWith('.run.app')) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
    })
  );

  app.use('/api/auth/register-company', express.json({ limit: '7mb' }));
  app.use('/api/employees/invitations/accept', express.json({ limit: '7mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(noSqlSanitizeMiddleware);

  app.get('/api/health/live', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({
      status: 'ok',
      service: 'TenantOS API',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  const readinessHandler = (_req: Request, res: Response) => {
    const database = db.getHealth();
    const ready = database.status === 'ok';
    res.set('Cache-Control', 'no-store').status(ready ? 200 : 503).json({
      status: ready ? 'ok' : 'unavailable',
      service: 'TenantOS API',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      dependencies: { database },
    });
  };
  app.get('/api/health', readinessHandler);
  app.get('/api/health/ready', readinessHandler);

  // Rate limit API traffic
  app.use('/api', apiRateLimiter);

  // Mount REST API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/tenants', tenantRoutes);
  app.use('/api/employees', employeeRoutes);
  app.use('/api/rbac', rbacRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/observability', observabilityRoutes);
  app.use('/api/superadmin', superAdminRoutes);

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Safe centralized error handler (never leaks stack traces or secrets)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    if (typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.too.large') {
      res.status(413).json({ error: 'Government proof upload exceeds the 5 MB file limit.' });
      return;
    }
    if (message === 'Not allowed by CORS') {
      res.status(403).json({ error: 'Origin not allowed.' });
      return;
    }
    console.error('[TenantOS API Error]', message);
    res.status(500).json({ error: 'An internal server error occurred.' });
  });

  return app;
}
