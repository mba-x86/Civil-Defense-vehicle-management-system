import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { asClaims, type Claims, type Tx } from '@/lib/db';
import { SESSION_COOKIE, claimsFor } from '@/lib/session';

export type Role = 'admin' | 'unit_manager';
export type Me = { id: string; email: string; name: string | null; role: Role; stationId: string | null };
export const ROLE_LABEL: Record<Role, string> = { admin: 'مدير النظام', unit_manager: 'مدير وحدة' };

/** Reads the role from app_metadata, which only a system admin can change (admin_save_user). */
export function roleOf(meta: unknown): { role: Role; stationId: string | null } | null {
  const m = (meta ?? {}) as { role?: string; station_id?: string };
  if (m.role === 'admin') return { role: 'admin', stationId: null };
  if (m.role === 'unit_manager' && m.station_id) return { role: 'unit_manager', stationId: m.station_id };
  return null;
}

/** The signed-in user's claims, looked up once per request. */
export const getClaims = cache(async (): Promise<Claims | null> => claimsFor((await cookies()).get(SESSION_COOKIE)?.value));

export const getMe = cache(async (): Promise<Me | null> => {
  const c = await getClaims();
  if (!c) return null;
  const r = roleOf(c.app_metadata);
  if (!r) return null;
  const um = c.user_metadata as { full_name?: string };
  return { id: c.sub, email: c.email, name: um.full_name ?? null, ...r };
});

/** Runs database work as the signed-in user (RLS applies). An expired session goes back to the login page. */
export async function withUser<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const c = await getClaims();
  if (!c || !roleOf(c.app_metadata)) redirect('/login');
  return asClaims(c, fn);
}

/** Admin-only pages: unit managers get a 404 rather than a hint that the page exists. */
export async function requireAdmin(): Promise<Me> {
  const me = await getMe();
  if (me?.role !== 'admin') notFound();
  return me;
}
