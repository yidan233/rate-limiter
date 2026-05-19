import { Router, Request, Response, NextFunction } from 'express';
import {
  listPolicies, getPolicy, getPolicyVersions,
  createPolicy, updatePolicy, rollbackPolicy, deletePolicy,
} from '../services/policyService';

const router = Router();

function wrap(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);
}

router.get('/', wrap(async (req, res) => {
  const activeOnly = req.query.active === 'true';
  const policies = await listPolicies(activeOnly);
  res.json({ policies });
}));

router.get('/:id', wrap(async (req, res) => {
  const policy = await getPolicy(parseInt(req.params.id));
  if (!policy) { res.status(404).json({ error: 'Not found' }); return; }
  res.json({ policy });
}));

router.get('/:id/versions', wrap(async (req, res) => {
  const versions = await getPolicyVersions(parseInt(req.params.id));
  res.json({ versions });
}));

router.post('/', wrap(async (req, res) => {
  const { name, subject_type, subject_value, resource_pattern, limit_count, window_seconds, priority } = req.body;
  if (!name || !subject_type || !limit_count || !window_seconds) {
    res.status(400).json({ error: 'name, subject_type, limit_count, window_seconds are required' });
    return;
  }
  const id = await createPolicy({ name, subject_type, subject_value, resource_pattern, limit_count, window_seconds, priority });
  res.status(201).json({ id, message: 'Policy created' });
}));

router.put('/:id', wrap(async (req, res) => {
  await updatePolicy(parseInt(req.params.id), req.body);
  res.json({ message: 'Policy updated' });
}));

router.post('/:id/rollback', wrap(async (req, res) => {
  const { version } = req.body as { version?: number };
  if (!version) { res.status(400).json({ error: 'version is required' }); return; }
  await rollbackPolicy(parseInt(req.params.id), version);
  res.json({ message: `Rolled back to version ${version}` });
}));

router.delete('/:id', wrap(async (req, res) => {
  await deletePolicy(parseInt(req.params.id));
  res.json({ message: 'Policy deleted' });
}));

// Global error handler for this router
router.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[policy-api] error:', err.message);
  res.status(500).json({ error: err.message });
});

export default router;
