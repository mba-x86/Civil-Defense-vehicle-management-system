import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { db, type Claims } from '@/lib/db';

export const SESSION_COOKIE = 'cdvms_session';
const DAYS = Number(process.env.SESSION_DAYS ?? 14);
export const SESSION_MAX_AGE = DAYS * 86400;

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  maxAge: SESSION_MAX_AGE,
  // Set COOKIE_SECURE=true once the app is only reached over HTTPS (Cloudflare Tunnel, Caddy...).
  secure: process.env.COOKIE_SECURE === 'true',
});

type UserRow = { id: string; email: string; app: Record<string, unknown> | null; meta: Record<string, unknown> | null };
const toClaims = (u: UserRow): Claims => ({ sub: u.id, email: u.email, role: 'authenticated', app_metadata: u.app ?? {}, user_metadata: u.meta ?? {} });

/** Checks email/password against the bcrypt hash (pgcrypto), so accounts moved from Supabase keep their passwords. */
export async function verifyPassword(email: string, password: string): Promise<Claims | null> {
  const [u] = await db()<UserRow[]>`
    select id, email, raw_app_meta_data as app, raw_user_meta_data as meta from auth.users
    where lower(email) = lower(${email}) and encrypted_password is not null
      and encrypted_password = extensions.crypt(${password}, encrypted_password)`;
  return u ? toClaims(u) : null;
}

export async function createSession(userId: string, userAgent: string | null): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db()`
    with gone as (delete from auth.sessions where not_after < now()),
    s as (insert into auth.sessions (user_id, token_hash, user_agent, not_after)
      values (${userId}, ${hash(token)}, ${userAgent?.slice(0, 300) ?? null}, now() + make_interval(days => ${DAYS})))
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
