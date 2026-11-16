import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { SUPABASE_KEY, SUPABASE_URL } from '@/lib/env';

export const dynamic = 'force-dynamic';

/**
 * Daily Vercel cron (vercel.json). Supabase's Free plan pauses a project after a week without
 * database activity; one tiny query a day keeps it awake. RLS makes the anonymous read return no rows,
 * but the request still reaches Postgres, which is what counts as activity.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) return new NextResponse('unauthorized', { status: 401 });
  const supabase = createClient(SUPABASE_URL(), SUPABASE_KEY(), { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await supabase.from('vehicle_types').select('id', { head: true, count: 'exact' }).limit(1);
  if (error) return NextResponse.json({ ok: false }, { status: 502, headers: { 'cache-control': 'no-store' } });
  return NextResponse.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
}
