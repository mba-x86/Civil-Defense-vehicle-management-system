import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** Liveness for Docker/systemd: the app answers and the database accepts a query. */
export async function GET() {
  try {
    await db()`select 1`;
    return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
