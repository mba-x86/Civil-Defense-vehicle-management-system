import 'server-only';
import postgres from 'postgres';

export type Tx = postgres.TransactionSql;
export type DbError = { code?: string; message: string };

const g = globalThis as unknown as { __cdvmsSql?: postgres.Sql };

/** One pool per process (survives dev hot reloads). Times are UTC, as the dates the app compares are. */
export function db(): postgres.Sql {
  if (!g.__cdvmsSql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    g.__cdvmsSql = postgres(url, {
      max: Number(process.env.DATABASE_POOL ?? 10),
      idle_timeout: 60,
      connect_timeout: 10,
      onnotice: () => {},
      transform: { undefined: null },
      connection: { TimeZone: 'UTC', application_name: 'cdvms' },
    });
  }
  return g.__cdvmsSql;
}

export type Claims = { sub: string; email: string; role: 'authenticated'; app_metadata: Record<string, unknown>; user_metadata: Record<string, unknown> };

/**
 * Runs `fn` in one transaction as the signed-in user: the claims are exposed to SQL through
 * auth.jwt()/auth.uid() and the role drops to `authenticated`, so every RLS policy applies.
 */
export function asClaims<T>(claims: Claims, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db().begin(async tx => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true), set_config('role', 'authenticated', true)`;
    return fn(tx);
  }) as Promise<T>;
}

/**
 * Runs one statement inside a savepoint and returns a SQL error as a value, so an action can show a message
 * and the rest of its transaction stays usable (a bare failed statement would abort the whole transaction).
 */
export async function attempt<T>(tx: Tx, fn: (sp: Tx) => Promise<T>): Promise<{ data: T; error: null } | { data: null; error: DbError }> {
  try {
    return { data: (await tx.savepoint(sp => fn(sp))) as T, error: null };
  } catch (e) {
    const err = e as { code?: string; message?: string };
    if (typeof err?.code !== 'string' || !/^[0-9A-Z]{5}$/.test(err.code)) throw e; // not a SQL error: let it surface
    return { data: null, error: { code: err.code, message: err.message ?? '' } };
  }
}
