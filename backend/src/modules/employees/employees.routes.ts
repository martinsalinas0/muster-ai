import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { idParams, parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission } from '../../middleware/authenticate.ts';
import { createEmployeeSchema, listEmployeesSchema, setRoleSchema, updateEmployeeSchema } from './employees.schemas.ts';
import * as service from './employees.service.ts';

export const employeesRouter = Router();

employeesRouter.use(authenticate);

employeesRouter.get('/', requirePermission('employees:read'), async (req, res) => {
  ok(res, await service.list(getAuth(req), parse(listEmployeesSchema, req.query)));
});

employeesRouter.get('/:id', requirePermission('employees:read'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.get(getAuth(req), id));
});

employeesRouter.post('/', requirePermission('employees:create'), async (req, res) => {
  created(res, await service.create(getAuth(req), parse(createEmployeeSchema, req.body)));
});

employeesRouter.patch('/:id', requirePermission('employees:update'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.update(getAuth(req), id, parse(updateEmployeeSchema, req.body)));
});

employeesRouter.put('/:id/role', requirePermission('employees:set_role'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.setRole(getAuth(req), id, parse(setRoleSchema, req.body).role));
});

employeesRouter.delete('/:id', requirePermission('employees:delete'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.remove(getAuth(req), id));
});
