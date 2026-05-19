import mysql from 'mysql2/promise';
import { config } from '../config';

let pool: mysql.Pool | null = null;

export function getPool(): mysql.Pool {
  if (!pool) {
    pool = mysql.createPool({
      host:              config.mysql.host,
      port:              config.mysql.port,
      user:              config.mysql.user,
      password:          config.mysql.password,
      database:          config.mysql.database,
      waitForConnections: true,
      connectionLimit:   10,
      queueLimit:        0,
    });
  }
  return pool;
}

// Retry connecting until MySQL is ready (useful on container startup)
export async function waitForDb(retries = 20, delayMs = 2000): Promise<void> {
  for (let i = 1; i <= retries; i++) {
    try {
      const conn = await getPool().getConnection();
      conn.release();
      console.log('[db] connected to MySQL');
      return;
    } catch (err) {
      console.log(`[db] MySQL not ready (attempt ${i}/${retries}), retrying...`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw new Error('[db] could not connect to MySQL after max retries');
}
