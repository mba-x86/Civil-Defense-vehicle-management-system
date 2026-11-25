import { NextResponse, type NextRequest } from 'next/server';
import { roleOf } from '@/lib/auth';
import { SESSION_COOKIE, claimsFor } from '@/lib/session';

/** Gate for every page: a valid session with a role, or the login page. Proxy runs on the Node.js runtime. */
export async function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const claims = token ? await claimsFor(token) : null;
  const isLogin = request.nextUrl.pathname === '/login';
  // Behind Caddy or the Cloudflare tunnel the server only sees its internal address; send the browser
  // back to the address it used (Host / X-Forwarded-* set by the proxy).
  const to = (pathname: string, search = '') => {
    const h = request.headers;
    const host = h.get('x-forwarded-host')?.split(',')[0].trim() || h.get('host') || request.nextUrl.host;
    const proto = h.get('x-forwarded-proto')?.split(',')[0].trim() || request.nextUrl.protocol.replace(':', '');
    const r = NextResponse.redirect(new URL(pathname + search, `${proto === 'https' ? 'https' : 'http'}://${host}`));
    if (token && !claims) r.cookies.delete(SESSION_COOKIE); // expired or revoked
    return r;
  };

  if (claims && !roleOf(claims.app_metadata)) {
    const r = to('/login', '?e=noaccess');
    r.cookies.delete(SESSION_COOKIE);
    return r;
  }
  if (!claims && !isLogin) return to('/login');
  if (claims && isLogin) return to('/');
  const res = NextResponse.next();
  if (token && !claims) res.cookies.delete(SESSION_COOKIE);
  return res;
}

export const config = {
  // /api/files checks its own signed tokens.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|api/files|api/health|offline.html|icons/|logo.png).*)'],
};
