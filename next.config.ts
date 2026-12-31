/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Queda escrito al construir: cuando la app corre, NEXT_OUTPUT ya no está (lo usa app/layout.tsx).
  env: { SERVIDOR_PROPIO: process.env.NEXT_OUTPUT === 'standalone' ? 'si' : 'no' },

  async headers() {
    return [{
      source: '/:ruta*',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },               // nadie mete la ERP dentro de otra página
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self), payment=(), usb=()' },
      ],
    }];
  },

  // En el servidor propio (Oracle, ops/oracle) la app corre sola con `node server.js`: se arma
  // «standalone». En Netlify no se define y todo sigue como siempre.
  ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' as const } : {}),

  // Permitir acceso desde la red local en desarrollo (celular por IP).
  // Sin la IP correcta aquí, Next 16 bloquea /_next y el móvil queda cargando.
  allowedDevOrigins: [
    '192.168.100.147', '192.168.100.98',
    '192.168.100.*', '192.168.0.*', '192.168.1.*', '10.0.0.*',
  ],

  // Tus redirecciones
  async redirects() {
    return [
      {
        source: '/',
        destination: '/login',
        // permanent:false → 307. Un 308 permanente lo cachea el navegador de
        // forma dura y rompería el día que exista una home en '/'.
        permanent: false,
      },
      // Los levantamientos se reemplazaron por la OT de visita técnica (fase 6).
      { source: '/levantamiento', destination: '/ordenes', permanent: false },
      { source: '/levantamiento/:ruta*', destination: '/ordenes', permanent: false },
      // La contabilidad son los libros de Finanzas (fase 41).
      { source: '/contabilidad', destination: '/finanzas?ver=libros', permanent: false },
      // Sueldos, costos, utilidad y calculadora HH: una sola pantalla (fase 38).
      { source: '/costos-empresa', destination: '/equipo', permanent: false },
      { source: '/cotizador/utilidad', destination: '/equipo', permanent: false },
      { source: '/calculo-hh', destination: '/equipo?ver=hh', permanent: false },
    ]
  },
};

export default nextConfig;