import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { SUPABASE_KEY, SUPABASE_URL } from '@/lib/env';

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(SUPABASE_URL(), SUPABASE_KEY(), {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Verifies the JWT signature; refreshes the session cookie when needed.
  const { data } = await supabase.auth.getClaims();
  const meta = (data?.claims?.app_metadata ?? {}) as { role?: string; station_id?: string };
  const hasRole = meta.role === 'admin' || (meta.role === 'unit_manager' && !!meta.station_id);
  if (data?.claims && !hasRole) {
    await supabase.auth.signOut();
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '?e=noaccess';
    const r = NextResponse.redirect(url);
    response.cookies.getAll().forEach(c => r.cookies.set(c));
    return r;
  }
  const authed = !!data?.claims;
  const isLogin = request.nextUrl.pathname === '/login';

  if (!authed && !isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    return NextResponse.redirect(url);
  }
  if (authed && isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|api/keepalive|offline.html|icons/|logo.png).*)'],
};
