import { Pool } from 'pg';

type StoreSeed = {
  projects: unknown[];
  users: unknown[];
};

let pool: Pool | null = null;

export async function initializeDataStore(seed: StoreSeed): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return;

  pool = new Pool({ connectionString });
  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL connection error:', err);
  });
  await pool.query(`
    CREATE TABLE IF NOT EXISTS dpr_app_state (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  for (const [key, value] of Object.entries(seed)) {
    await pool.query(
      `INSERT INTO dpr_app_state (key, value)
       VALUES ($1, $2::jsonb)
       ON CONFLICT (key) DO NOTHING`,
      [key, JSON.stringify(value)]
    );
  }
}

export function isDatabaseStorageEnabled(): boolean {
  return pool !== null;
}

export async function readStoredValue<T>(key: string): Promise<T | null> {
  if (!pool) return null;
  const result = await pool.query<{ value: T }>(
    'SELECT value FROM dpr_app_state WHERE key = $1',
    [key]
  );
  return result.rows[0]?.value ?? null;
}

export async function writeStoredValue(key: string, value: unknown): Promise<void> {
  if (!pool) throw new Error('Persistent database storage is not initialized.');
  await pool.query(
    `INSERT INTO dpr_app_state (key, value, updated_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (key)
     DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, JSON.stringify(value)]
  );
}
