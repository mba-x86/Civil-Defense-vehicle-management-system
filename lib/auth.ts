import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { asClaims, type Claims, type Tx } from '@/lib/db';
import { SESSION_COOKIE, claimsFor } from '@/lib/session';

export type Role = 'admin' | 'unit_manager';
/** `isMain`: the Main Administrator, the only account that manages passwords. */
export type Me = { id: string; email: string; name: string | null; role: Role; stationId: string | null; isMain: boolean };
export const ROLE_LABEL: Record<Role, string> = { admin: 'مدير النظام', unit_manager: 'مدير وحدة' };
/** The role as shown to people: the Main Administrator is named as such. */
export const roleLabel = (me: Pick<Me, 'role' | 'isMain'>) => (me.isMain ? 'المدير الرئيسي' : ROLE_LABEL[me.role]);

/** Reads the role from app_metadata, which only a system admin can change (admin_save_user). */
export function roleOf(meta: unknown): { role: Role; stationId: string | null; isMain: boolean } | null {
  const m = (meta ?? {}) as { role?: string; station_id?: string; main?: boolean };
  if (m.role === 'admin') return { role: 'admin', stationId: null, isMain: m.main === true };
  if (m.role === 'unit_manager' && m.station_id) return { role: 'unit_manager', stationId: m.station_id, isMain: false };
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

/** Pages only the Main Administrator may see (password management): everyone else gets a 404. */
export async function requireMain(): Promise<Me> {
  const me = await getMe();
  if (!me?.isMain) notFound();
  return me;
}

/** Admin-only pages: unit managers get a 404 rather than a hint that the page exists. */
export async function requireAdmin(): Promise<Me> {
  const me = await getMe();
  if (me?.role !== 'admin') notFound();
  return me;
}
