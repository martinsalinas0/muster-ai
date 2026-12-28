import { Router } from 'express';
import { ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission } from '../../middleware/authenticate.ts';
import { rangeSchema } from '../exports/exports.schemas.ts';
import { callbacks } from './reports.callbacks.ts';
import * as jobs from './reports.jobs.ts';
import * as money from './reports.money.ts';
import * as people from './reports.people.ts';
import * as quotes from './reports.quotes.ts';
import { owedSchema, zonedRangeSchema } from './reports.schemas.ts';
import * as service from './reports.service.ts';

export const reportsRouter = Router();

reportsRouter.use(authenticate);

// Whoever sees what each job cost may see it added up.
reportsRouter.get('/profit', requirePermission('job_costs:manage'), async (req, res) => {
  ok(res, await service.profit(getAuth(req), parse(zonedRangeSchema, req.query)));
});
reportsRouter.get('/callbacks', requirePermission('job_costs:manage'), async (req, res) => {
  ok(res, await callbacks(getAuth(req), parse(zonedRangeSchema, req.query)));
});

// The others add up what the files for the accountant list, for the same people.
reportsRouter.get('/money', requirePermission('exports:read'), async (req, res) => {
  ok(res, await money.moneyIn(getAuth(req), parse(rangeSchema, req.query)));
});
reportsRouter.get('/owed', requirePermission('exports:read'), async (req, res) => {
  ok(res, await money.owed(getAuth(req), parse(owedSchema, req.query).timeZone));
});
reportsRouter.get('/jobs', requirePermission('exports:read'), async (req, res) => {
  ok(res, await jobs.jobs(getAuth(req), parse(zonedRangeSchema, req.query)));
});
reportsRouter.get('/people', requirePermission('exports:read'), async (req, res) => {
  ok(res, await people.people(getAuth(req), parse(zonedRangeSchema, req.query)));
});
reportsRouter.get('/customers', requirePermission('exports:read'), async (req, res) => {
  ok(res, await people.customers(getAuth(req), parse(zonedRangeSchema, req.query)));
});
reportsRouter.get('/quotes', requirePermission('exports:read'), async (req, res) => {
  ok(res, await quotes.quotes(getAuth(req), parse(zonedRangeSchema, req.query)));
});
