import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { db, type Claims } from '@/lib/db';

export const SESSION_COOKIE = 'cdvms_session';
const DAYS = Number(process.env.SESSION_DAYS ?? 14);
export const SESSION_MAX_AGE = DAYS * 86400;

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
/** The form in which a session token is stored (and compared) in the database. */
export const tokenHash = hash;

/** `remember`: «تذكّرني على هذا الجهاز». Without it the cookie lives until the browser closes (and the session 12 hours at most). */
export const cookieOptions = (remember = true) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  ...(remember ? { maxAge: SESSION_MAX_AGE } : {}),
  // Set COOKIE_SECURE=true once the app is only reached over HTTPS (Cloudflare Tunnel, Caddy...).
  secure: process.env.COOKIE_SECURE === 'true',
});

type UserRow = { id: string; email: string; app: Record<string, unknown> | null; meta: Record<string, unknown> | null };
const toClaims = (u: UserRow): Claims => ({ sub: u.id, email: u.email, role: 'authenticated', app_metadata: u.app ?? {}, user_metadata: u.meta ?? {} });

/** Checks email/password inside the database (bcrypt via pgcrypto), so accounts moved from Supabase keep their passwords. */
export async function verifyPassword(email: string, password: string): Promise<Claims | null> {
  const [u] = await db()<{ o_id: string; o_email: string; o_app: Record<string, unknown> | null; o_meta: Record<string, unknown> | null }[]>`
    select * from public.auth_verify_password(${email}, ${password})`;
  return u ? toClaims({ id: u.o_id, email: u.o_email, app: u.o_app, meta: u.o_meta }) : null;
}

export async function createSession(userId: string, userAgent: string | null, remember = true): Promise<string> {
  const lifetime = remember ? `${DAYS} days` : '12 hours';
  const token = randomBytes(32).toString('base64url');
  await db()`
    with gone as (delete from auth.sessions where not_after < now()),
    s as (insert into auth.sessions (user_id, token_hash, user_agent, not_after)
      values (${userId}, ${hash(token)}, ${userAgent?.slice(0, 300) ?? null}, now() + ${lifetime}::interval))
    update auth.users set last_sign_in_at = now() where id = ${userId}`;
  return token;
}

/** Resolves a session cookie to the user's current claims; role changes apply on the next request. */
export async function claimsFor(token: string | undefined): Promise<Claims | null> {
  if (!token || token.length > 100) return null;
  const [u] = await db()<UserRow[]>`
    select u.id, u.email, u.raw_app_meta_data as app, u.raw_user_meta_data as meta
    from auth.sessions s join auth.users u on u.id = s.user_id
    where s.token_hash = ${hash(token)} and s.not_after > now()`;
  return u ? toClaims(u) : null;
}

export async function destroySession(token: string | undefined): Promise<void> {
  if (!token) return;
  await db()`delete from auth.sessions where token_hash = ${hash(token)} or not_after < now()`;
}
