import { NextResponse, type NextRequest } from 'next/server';

const APP_PREFIXES = [
  '/dashboard',
  '/conversations',
  '/appointments',
  '/knowledge',
  '/learning',
  '/integrations',
  '/logs',
  '/docs',
  '/billing',
  '/agent',
  '/admin',
];

/**
 * Cheap edge guard: if there is no session cookie at all, send the user to /login.
 * Real authorization happens in the API on every request.
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasSession = req.cookies.has('pa_at') || req.cookies.has('pa_csrf');
  if (APP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`)) && !hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    // keep the query so a deep link like /billing?buy=STARTER survives the sign-in
    url.searchParams.set('next', pathname + req.nextUrl.search);
    return NextResponse.redirect(url);
  }
  if ((pathname === '/login' || pathname === '/signup') && req.cookies.has('pa_at')) {
    // already signed in: go where the link pointed (same-site only), keeping an affiliate
    // link's coupon and utm_* tags so the page there can remember them
    const next = req.nextUrl.searchParams.get('next');
    const url = req.nextUrl.clone();
    url.pathname = next && /^\/(?![/\\])[^?#]*$/.test(next) ? next : '/dashboard';
    url.search = '';
    for (const [k, v] of req.nextUrl.searchParams)
      if (k === 'coupon' || k.startsWith('utm_')) url.searchParams.set(k, v);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next|favicon.ico|.*\\..*).*)'],
};
