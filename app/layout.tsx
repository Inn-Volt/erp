import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { headers } from 'next/headers';
import { Archivo, Barlow } from 'next/font/google';
import './globals.css';
import PWARegister from '@/components/PWARegister';

// Tipografías de la marca InnVolt (las mismas del sitio innvolt.cl), auto-hospedadas por Next:
// Archivo para títulos (con el eje de ancho: la guía de marca la usa al 112 %) y Barlow para el texto.
const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-archivo', display: 'swap' });
const barlow = Barlow({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-barlow', display: 'swap' });

export const metadata: Metadata = {
  title: 'InnVolt — Cotizador ERP',
  description: 'Sistema de cotizaciones eléctricas InnVolt SpA',
  manifest: '/manifest.webmanifest',
  applicationName: 'InnVolt',
  appleWebApp: { capable: true, title: 'InnVolt', statusBarStyle: 'default' },
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16.png', sizes: '16x16', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#1a1813' },
    { media: '(prefers-color-scheme: dark)',  color: '#14130f' },
  ],
};

/**
 * Aplica el tema guardado ANTES del primer pintado (sin destello). Si la
 * persona nunca eligió, se respeta la preferencia de su equipo.
 */
const APLICAR_TEMA = `(function(){try{
  var t = localStorage.getItem('innvolt-tema');
  if (!t) t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  if (t === 'dark') document.documentElement.classList.add('dark');
}catch(e){}})();`;

/**
 * Netlify agrega en <head> un salto de línea y un comentario («This site is hosted on Netlify…»)
 * que React no espera al hidratar: lanza el error #418 y rehace la página entera en el navegador.
 * Se quitan (el comentario y los textos en blanco sueltos: React nunca pone texto directo en
 * <head>) con beforeInteractive, que Next corre siempre ANTES de hidratar.
 */
const SIN_COMENTARIO_NETLIFY = `(function(){try{
  for (var n = document.head.firstChild; n;) {
    var s = n.nextSibling;
    if ((n.nodeType === 8 && /Netlify/.test(n.nodeValue)) || (n.nodeType === 3 && !n.nodeValue.trim())) n.remove();
    n = s;
  }
}catch(e){}})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // En el servidor propio cada página lleva su código (CSP, ops/oracle/app/proxy.ts) y se arma al
  // pedirla. En Netlify no: las páginas siguen saliendo hechas de antemano.
  const nonce = process.env.SERVIDOR_PROPIO === 'si' ? (await headers()).get('x-nonce') ?? undefined : undefined;
  return (
    <html lang="es" suppressHydrationWarning className={`${archivo.variable} ${barlow.variable}`}>
      <head>
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: APLICAR_TEMA }} />
        <Script id="sin-comentario-netlify" nonce={nonce} strategy="beforeInteractive">{SIN_COMENTARIO_NETLIFY}</Script>
      </head>
      <body>
        {children}
        <PWARegister />
      </body>
    </html>
  );
}
