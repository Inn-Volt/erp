// La política de contenido (CSP) de la ERP en el servidor propio. El Dockerfile copia este archivo a la
// raíz al construir; en Netlify no existe, y todo sigue como siempre.
//
// Cada página sale con un código al azar que solo llevan los programas de la ERP: si alguien lograra
// meter código en un dato (un nombre, una nota), el navegador no lo ejecuta. Y la página solo puede
// hablar con este mismo servidor: aunque algo corriera, no tiene a dónde mandar los datos.
import { NextResponse, type NextRequest } from 'next/server';

export function politica(nonce: string, base: string, desarrollo = false): string {
  const api = new URL(base);
  const vivo = `${api.protocol === 'https:' ? 'wss:' : 'ws:'}//${api.host}`;
  return [
    "default-src 'none'",
    // 'wasm-unsafe-eval': armar los PDF (@react-pdf) usa WebAssembly. No permite eval().
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${desarrollo ? " 'unsafe-eval'" : ''}`,
    // Los estilos van en los elementos (style=…): se permiten; no ejecutan nada.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${api.origin}`,
    `media-src 'self' blob: ${api.origin}`,
    "font-src 'self' data:",
    `connect-src 'self' data: blob: ${api.origin} ${vivo}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function proxy(req: NextRequest) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
  const csp = politica(nonce, process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NODE_ENV !== 'production');
  const cab = new Headers(req.headers);
  cab.set('x-nonce', nonce);
  cab.set('Content-Security-Policy', csp);   // de aquí Next saca el código para sus propios programas
  const res = NextResponse.next({ request: { headers: cab } });
  res.headers.set('Content-Security-Policy', csp);
  return res;
}

export const config = {
  // Las páginas. No los archivos fijos ni la API (que no devuelve páginas).
  matcher: ['/((?!api/|_next/static|_next/image|.*\\.(?:png|svg|ico|js|webmanifest|txt|woff2?)$).*)'],
};
