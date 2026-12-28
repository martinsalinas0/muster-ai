import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.ts';
import { errorHandler, notFoundHandler } from './middleware/error-handler.ts';
import { healthRouter } from './modules/health/health.routes.ts';
import { authRouter } from './modules/auth/auth.routes.ts';
import { checklistsRouter } from './modules/checklists/checklists.routes.ts';
import { companyRequestsRouter } from './modules/company-requests/company-requests.routes.ts';
import { customersRouter } from './modules/customers/customers.routes.ts';
import { customerAccessRouter } from './modules/customer-access/customer-access.routes.ts';
import { employeesRouter } from './modules/employees/employees.routes.ts';
import { contractorPayRouter, myPayRouter } from './modules/contractor-pay/contractor-pay.routes.ts';
import { contractorsRouter } from './modules/contractors/contractors.routes.ts';
import { jobsRouter } from './modules/jobs/jobs.routes.ts';
import { daysOffRouter } from './modules/days-off/days-off.routes.ts';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.ts';
import { equipmentRouter } from './modules/equipment/equipment.routes.ts';
import { exportsRouter } from './modules/exports/exports.routes.ts';
import { invoicesRouter } from './modules/invoices/invoices.routes.ts';
import { myPapersRouter } from './modules/papers/papers.routes.ts';
import { myPlacesRouter } from './modules/places/places.routes.ts';
import { priceListRouter } from './modules/price-list/price-list.routes.ts';
import { publicRouter } from './modules/public/public.routes.ts';
import { quotesRouter } from './modules/quotes/quotes.routes.ts';
import { reportsRouter } from './modules/reports/reports.routes.ts';
import { routesRouter } from './modules/routes/routes.routes.ts';
import { searchRouter } from './modules/search/search.routes.ts';
import { suppliesRouter } from './modules/supplies/supplies.routes.ts';
import { usersRouter } from './modules/users/users.routes.ts';
import { workRequestsRouter } from './modules/work-requests/work-requests.routes.ts';

const WORK_REQUESTS_PER_HOUR = 5;

export interface AppOptions {
  /** Overrides for tests. */
  authRateLimit?: { limit?: number; refreshLimit?: number; windowMs?: number };
  workRequestLimit?: number;
}

export function createApp(options: AppOptions = {}) {
  const app = express();

  app.set('trust proxy', env.trustProxy);
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => {
        // Non-browser clients send no Origin header.
        if (!origin || env.corsOrigins.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/health', healthRouter);
  app.use(
    '/auth',
    authRouter({
      rateLimit: {
        limit: options.authRateLimit?.limit ?? env.authRateLimitMax,
        refreshLimit: options.authRateLimit?.refreshLimit ?? env.refreshRateLimitMax,
        windowMs: options.authRateLimit?.windowMs ?? env.authRateLimitWindowMs,
      },
    }),
  );

  app.use('/dashboard', dashboardRouter);
  app.use('/customers', customersRouter);
  app.use('/customer-access', customerAccessRouter);
  app.use('/employees', employeesRouter);
  app.use('/contractors', contractorsRouter);
  app.use('/jobs', jobsRouter);
  app.use('/invoices', invoicesRouter);
  app.use('/quotes', quotesRouter);
  app.use('/price-list', priceListRouter);
  app.use('/checklists', checklistsRouter);
  app.use('/equipment', equipmentRouter);
  app.use('/contractor-pay', contractorPayRouter);
  app.use('/my/pay', myPayRouter);
  app.use('/my/papers', myPapersRouter);
  app.use('/my/places', myPlacesRouter);
  app.use('/exports', exportsRouter);
  app.use('/days-off', daysOffRouter);
  app.use('/reports', reportsRouter);
  app.use('/routes', routesRouter);
  app.use('/search', searchRouter);
  app.use('/supplies', suppliesRouter);
  app.use('/users', usersRouter);
  app.use('/work-requests', workRequestsRouter);
  app.use('/company-requests', companyRequestsRouter);
  app.use(
    '/public',
    publicRouter({
      limit: options.authRateLimit?.refreshLimit ?? env.refreshRateLimitMax,
      windowMs: options.authRateLimit?.windowMs ?? env.authRateLimitWindowMs,
      requestLimit: options.workRequestLimit ?? WORK_REQUESTS_PER_HOUR,
    }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
