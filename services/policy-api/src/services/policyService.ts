import { ResultSetHeader, RowDataPacket } from 'mysql2';
import { getPool } from '../db/mysql';
import { publishInvalidation } from './redis';

export interface Policy {
  id?: number;
  name: string;
  subject_type: 'user' | 'api_key' | 'ip' | 'global';
  subject_value?: string | null;
  resource_pattern?: string;
  limit_count: number;
  window_seconds: number;
  priority?: number;
  is_active?: boolean;
  current_version?: number;
}

export async function listPolicies(activeOnly = false): Promise<Policy[]> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    activeOnly
      ? 'SELECT * FROM policies WHERE is_active = 1 ORDER BY priority DESC'
      : 'SELECT * FROM policies ORDER BY priority DESC',
  );
  return rows as Policy[];
}

export async function getPolicy(id: number): Promise<Policy | null> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT * FROM policies WHERE id = ?', [id],
  );
  return (rows[0] as Policy) ?? null;
}

export async function getPolicyVersions(id: number): Promise<RowDataPacket[]> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT * FROM policy_versions WHERE policy_id = ? ORDER BY version DESC', [id],
  );
  return rows;
}

export async function createPolicy(data: Policy): Promise<number> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [result] = await conn.query<ResultSetHeader>(
      `INSERT INTO policies
         (name, subject_type, subject_value, resource_pattern, limit_count, window_seconds, priority, is_active, current_version)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)`,
      [
        data.name,
        data.subject_type,
        data.subject_value ?? null,
        data.resource_pattern ?? '*',
        data.limit_count,
        data.window_seconds,
        data.priority ?? 0,
      ],
    );
    const id = result.insertId;

    await conn.query(
      `INSERT INTO policy_versions (policy_id, version, snapshot) VALUES (?, 1, ?)`,
      [id, JSON.stringify({ ...data, version: 1 })],
    );

    await conn.commit();
    await publishInvalidation(`created:${id}`);
    return id;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function updatePolicy(id: number, data: Partial<Policy>): Promise<void> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query<RowDataPacket[]>(
      'SELECT * FROM policies WHERE id = ? FOR UPDATE', [id],
    );
    if (!rows[0]) throw new Error('Policy not found');

    const current = rows[0] as Policy;
    const newVersion = (current.current_version ?? 1) + 1;
    const updated = { ...current, ...data };

    await conn.query(
      `UPDATE policies
       SET name=?, subject_type=?, subject_value=?, resource_pattern=?,
           limit_count=?, window_seconds=?, priority=?, is_active=?,
           current_version=?, updated_at=NOW()
       WHERE id=?`,
      [
        updated.name, updated.subject_type, updated.subject_value ?? null,
        updated.resource_pattern ?? '*', updated.limit_count,
        updated.window_seconds, updated.priority ?? 0,
        updated.is_active ? 1 : 0, newVersion, id,
      ],
    );

    await conn.query(
      `INSERT INTO policy_versions (policy_id, version, snapshot) VALUES (?, ?, ?)`,
      [id, newVersion, JSON.stringify({ ...updated, version: newVersion })],
    );

    await conn.commit();
    await publishInvalidation(`updated:${id}`);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function rollbackPolicy(id: number, toVersion: number): Promise<void> {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [vRows] = await conn.query<RowDataPacket[]>(
      'SELECT * FROM policy_versions WHERE policy_id = ? AND version = ?', [id, toVersion],
    );
    if (!vRows[0]) throw new Error(`Version ${toVersion} not found for policy ${id}`);

    const snapshot = JSON.parse(vRows[0].snapshot as string) as Policy;

    const [pRows] = await conn.query<RowDataPacket[]>(
      'SELECT current_version FROM policies WHERE id = ?', [id],
    );
    if (!pRows[0]) throw new Error('Policy not found');

    const newVersion = (pRows[0].current_version as number) + 1;

    await conn.query(
      `UPDATE policies
       SET name=?, subject_type=?, subject_value=?, resource_pattern=?,
           limit_count=?, window_seconds=?, priority=?, is_active=?,
           current_version=?, updated_at=NOW()
       WHERE id=?`,
      [
        snapshot.name, snapshot.subject_type, snapshot.subject_value ?? null,
        snapshot.resource_pattern ?? '*', snapshot.limit_count,
        snapshot.window_seconds, snapshot.priority ?? 0,
        snapshot.is_active ? 1 : 0, newVersion, id,
      ],
    );

    await conn.query(
      `INSERT INTO policy_versions (policy_id, version, snapshot) VALUES (?, ?, ?)`,
      [id, newVersion, JSON.stringify({
        ...snapshot,
        version: newVersion,
        rollback_from: toVersion,
      })],
    );

    await conn.commit();
    await publishInvalidation(`rollback:${id}:v${toVersion}`);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function deletePolicy(id: number): Promise<void> {
  await getPool().query('DELETE FROM policies WHERE id = ?', [id]);
  await publishInvalidation(`deleted:${id}`);
}
