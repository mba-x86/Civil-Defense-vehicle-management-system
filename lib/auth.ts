import 'server-only';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export type Role = 'admin' | 'unit_manager';
export type Me = { id: string; email: string; name: string | null; role: Role; stationId: string | null };
export const ROLE_LABEL: Record<Role, string> = { admin: 'مدير النظام', unit_manager: 'مدير وحدة' };

/** Reads the role from the verified JWT. app_metadata is only writable with the secret key, never by the user. */
export function roleOf(meta: unknown): { role: Role; stationId: string | null } | null {
  const m = (meta ?? {}) as { role?: string; station_id?: string };
  if (m.role === 'admin') return { role: 'admin', stationId: null };
  if (m.role === 'unit_manager' && m.station_id) return { role: 'unit_manager', stationId: m.station_id };
  return null;
}

export const getMe = cache(async (): Promise<Me | null> => {
  const s = await createClient();
  const { data } = await s.auth.getClaims();
  const c = data?.claims;
  if (!c) return null;
  const r = roleOf(c.app_metadata);
  if (!r) return null;
  const um = (c.user_metadata ?? {}) as { full_name?: string };
  return { id: c.sub, email: String(c.email ?? ''), name: um.full_name ?? null, ...r };
});

/** Admin-only pages: unit managers get a 404 rather than a hint that the page exists. */
export async function requireAdmin(): Promise<Me> {
  const me = await getMe();
  if (me?.role !== 'admin') notFound();
  return me;
}
