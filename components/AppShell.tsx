'use client';

/**
 * Armazón de la aplicación (marca InnVolt).
 *  · Menú corto, siempre a la vista: las opciones, su orden y sus permisos están en lib/menu.ts.
 *    Lo que se ajusta de vez en cuando vive en Configuración.
 *  · Escritorio: menú fijo a la altura de la pantalla; plegado queda una barra angosta con el ícono
 *    de cada opción. Arriba: dónde se está, «Crear», el buscador, los avisos, el tema y la cuenta.
 *  · Celular: barra de abajo con lo de todos los días, «+» al medio y «Menú», que abre el cajón.
 *  · Salir de una sección pregunta si hay cambios sin guardar (cotizador).
 *  · Buscador global (Ctrl+K o «/»): clientes, cotizaciones, secciones y «crear…». Esc cierra
 *    la ventana emergente de arriba (y pregunta si se escribió algo en ella).
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, PanelLeftClose, PanelLeftOpen, Menu, X, Lock, Loader2, AlertTriangle } from 'lucide-react';
import ThemeToggle from '@/components/ThemeToggle';
import { LogoImg } from '@/components/Logo';
import BotonCrear from '@/components/BotonCrear';
import CampanaAvisos from '@/components/CampanaAvisos';
import BuscadorGlobal from '@/components/BuscadorGlobal';
import CerrarConEscape from '@/components/CerrarConEscape';
import { useAvisos } from '@/hooks/useAvisos';
import { marcarInsignia, resincronizarPush } from '@/lib/push';
import { confirmarSalida } from '@/hooks/useSinGuardar';
import { usePermisos } from '@/hooks/usePermisos';
import { barraCelular, CONFIGURACION, MENU, ubicacionDe, visibles, type Opcion } from '@/lib/menu';
import { rutaApagada } from '@/lib/modulos';
import { permisosDeRuta } from '@/lib/permisos';

export default function AppShell({ userName, userId, onLogout, children }: {
  userName: string;
  userId?: string | null;
  onLogout: () => void;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { perfil, roles, permisos, cargando, error, sinMigracion, puedeAlguno, recargar } = usePermisos();
  const avisos = useAvisos(userId && !sinMigracion && !cargando ? userId : null);

  // Avisos al celular: al abrir la app se revisa la suscripción de este equipo (se renueva sola
  // si el navegador la perdió) y el número sobre el ícono sigue a los avisos sin leer.
  useEffect(() => { if (userId) resincronizarPush(); }, [userId]);
  useEffect(() => { if (userId && !cargando) marcarInsignia(avisos.noLeidos); }, [userId, cargando, avisos.noLeidos]);

  // Menú filtrado por permisos: un grupo sin opciones visibles no se muestra.
  const menu = useMemo(() => visibles(MENU, puedeAlguno), [puedeAlguno]);
  const abajo = useMemo(() => barraCelular(puedeAlguno), [puedeAlguno]);
  const primeraPermitida = menu[0]?.items[0]?.href || null;
  // Las pantallas a las que se puede saltar desde el buscador: las del menú y las fichas de Configuración.
  const paginas = useMemo(() => [...menu, ...visibles(CONFIGURACION, puedeAlguno).map(g => ({ ...g, grupo: 'Configuración' }))]
    .flatMap(g => g.items.map(o => ({ href: o.href, label: o.label, grupo: g.grupo, ayuda: o.ayuda }))), [menu, puedeAlguno]);
  const requeridos = permisosDeRuta(pathname);
  const sinAccesoARuta = !cargando && !!requeridos && !puedeAlguno(requeridos);

  // El inicio por omisión son los Resultados (/dashboard): quien no lo ve entra a su primera pantalla.
  useEffect(() => {
    if (sinAccesoARuta && pathname === '/dashboard' && primeraPermitida && primeraPermitida !== '/dashboard') {
      router.replace(primeraPermitida);
    }
  }, [sinAccesoARuta, pathname, primeraPermitida, router]);

  const [abierto, setAbierto] = useState(false);       // cajón en celular
  const [plegado, setPlegado] = useState(false);       // menú plegado en escritorio
  // El nombre de la opción apuntada en el menú plegado, y a qué altura mostrarlo.
  const [pista, setPista] = useState<{ texto: string; y: number } | null>(null);
  const apuntar = (e: React.SyntheticEvent) => {
    const o = (e.target as HTMLElement).closest<HTMLElement>('a, button');
    const r = o?.getBoundingClientRect();
    setPista(o && r ? { texto: o.getAttribute('aria-label') || '', y: r.top + r.height / 2 } : null);
  };
  // Dónde se está: la opción marcada en el menú y, dentro de Configuración, la ficha.
  const aqui = useMemo(() => ubicacionDe(pathname), [pathname]);
  // «Trabajos / Trabajos» no dice nada: el grupo se muestra solo si se llama distinto.
  const lugar = aqui && aqui.grupo !== aqui.opcion.label ? aqui.grupo : '';

  useEffect(() => { setAbierto(false); }, [pathname]);
  useEffect(() => {
    try { setPlegado(localStorage.getItem('innvolt-menu-plegado') === '1'); } catch { /* sin almacenamiento */ }
  }, []);
  useEffect(() => {
    document.body.style.overflow = abierto ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [abierto]);

  const alternar = () => setPlegado(p => {
    const s = !p;
    try { localStorage.setItem('innvolt-menu-plegado', s ? '1' : '0'); } catch { /* ok */ }
    return s;
  });

  /** Navegar sin perder una cotización a medio hacer. */
  const guardia = (e: React.MouseEvent, href: string) => {
    if (href !== pathname && !confirmarSalida()) e.preventDefault();
  };

  const nombreVisible = perfil?.nombre || userName;
  const iniciales = nombreVisible.split(/[\s._@-]+/).filter(Boolean).slice(0, 2).map(s => s[0]).join('').toUpperCase() || 'IV';
  const rolVisible = sinMigracion ? 'Administrador' : (roles.length ? roles.join(' · ') : 'Sin rol asignado');
  const inicio = '/inicio';

  const marca = (
    <Link href={inicio} onClick={e => guardia(e, inicio)} className="flex items-center px-5 py-4" aria-label="InnVolt — inicio">
      <LogoImg height={26} />
    </Link>
  );

  const marcada = (o: Opcion) => aqui?.opcion.href === o.href;

  const nav = (
    <nav className="sin-barra flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-3" aria-label="Menú">
      {menu.map((g, i) => (
        <div key={g.grupo || i} className={`flex flex-col gap-0.5 ${i === 0 ? '' : g.grupo ? 'mt-3' : 'mt-auto pt-3'}`}>
          {g.grupo && <p className="px-3 pb-1 text-xs font-semibold tracking-wide text-content-muted">{g.grupo}</p>}
          {g.items.map(o => (
            <Link key={o.href} href={o.href} title={o.ayuda} onClick={e => guardia(e, o.href)} aria-current={marcada(o) ? 'page' : undefined}
              className={`relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition md:py-1.5 ${
                marcada(o) ? 'bg-surface-3 font-semibold text-content' : 'text-content-muted hover:bg-surface-3 hover:text-content'}`}>
              {marcada(o) && <span aria-hidden className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-innvolt" />}
              <o.icono size={17} className={`shrink-0 ${marcada(o) ? 'text-accent' : ''}`} aria-hidden />{o.label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );

  const claseAcceso = (activo: boolean) =>
    `flex h-[60px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs ${activo ? 'font-semibold text-content' : 'text-content-muted'}`;
  const acceso = (o: Opcion) => (
    <Link key={o.href} href={o.href} onClick={e => guardia(e, o.href)} aria-current={marcada(o) ? 'page' : undefined} className={claseAcceso(marcada(o))}>
      <o.icono size={21} className={marcada(o) ? 'text-accent' : ''} aria-hidden /><span className="max-w-full truncate px-1">{o.label}</span>
    </Link>
  );

  const campana = userId && !sinMigracion ? <CampanaAvisos datos={avisos} /> : null;

  const aviso = (titulo: string, texto: string, accion?: React.ReactNode) => (
    <div className="mx-auto mt-10 max-w-md rounded-2xl border border-line bg-surface p-6 text-center">
      <Lock size={28} className="mx-auto mb-3 text-content-muted" />
      <h1 className="mb-1 font-display text-lg font-bold text-content">{titulo}</h1>
      <p className="text-sm text-content-muted">{texto}</p>
      {accion && <div className="mt-4 flex justify-center gap-2">{accion}</div>}
    </div>
  );

  let contenido: React.ReactNode = children;
  if (cargando) {
    contenido = <div className="flex justify-center py-16 text-content-muted"><Loader2 size={22} className="iv-spin" /></div>;
  } else if (error) {
    contenido = aviso('No se pudieron cargar tus permisos', error,
      <button className="btn btn-primary" onClick={() => recargar()}>Reintentar</button>);
  } else if (!sinMigracion && perfil && !perfil.activo) {
    contenido = aviso('Tu usuario está desactivado', 'Pídele al administrador que lo active de nuevo.',
      <button className="btn btn-ghost" onClick={onLogout}>Cerrar sesión</button>);
  } else if (!sinMigracion && permisos.length === 0) {
    contenido = aviso('Aún no tienes permisos', 'Tu usuario está creado, pero falta que el administrador te asigne un rol (Configuración → Usuarios).',
      <><button className="btn btn-ghost" onClick={() => recargar()}>Revisar de nuevo</button><button className="btn btn-ghost" onClick={onLogout}>Cerrar sesión</button></>);
  } else if (rutaApagada(pathname)) {
    contenido = aviso('Este módulo está apagado', 'No se usa por ahora en InnVolt. Si lo necesitas, pídele al administrador que lo encienda.',
      primeraPermitida ? <Link href={primeraPermitida} className="btn btn-primary">Ir a mi inicio</Link> : undefined);
  } else if (sinAccesoARuta) {
    contenido = aviso('Sin acceso a esta sección', 'Tu rol no incluye este permiso. Si lo necesitas, pídeselo al administrador.',
      primeraPermitida ? <Link href={primeraPermitida} className="btn btn-primary">Ir a mi inicio</Link> : undefined);
  }

  const salir = () => { if (confirmarSalida()) onLogout(); };
  const pie = (
    <div className="flex items-center gap-1 border-t border-line p-2">
      <Link href="/mi-cuenta" onClick={e => guardia(e, '/mi-cuenta')} title="Mi cuenta" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1.5 hover:bg-surface-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-innvolt text-xs font-bold text-innvolt-ink">{iniciales}</span>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium text-content">{nombreVisible}</span>
          <span className="block truncate text-xs text-content-muted" title={rolVisible}>{rolVisible}</span>
        </span>
      </Link>
      <button onClick={salir} title="Cerrar sesión" aria-label="Cerrar sesión"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-content-muted transition hover:bg-surface-3 hover:text-content">
        <LogOut size={16} />
      </button>
    </div>
  );

  return (
    <div className="flex h-dvh overflow-hidden bg-surface-2">
      <CerrarConEscape />
      {/* Menú lateral (escritorio): fijo a la altura de la pantalla; solo el contenido hace scroll */}
      <aside className={`zona-tinta hidden h-full w-60 shrink-0 flex-col border-r border-line bg-surface ${plegado ? '' : 'md:flex'}`}
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <div className="flex items-center justify-between pr-3">
          {marca}
          <button onClick={alternar} title="Ocultar menú" aria-label="Ocultar menú"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-content-muted hover:bg-surface-3 hover:text-content">
            <PanelLeftClose size={17} />
          </button>
        </div>
        {nav}
        {pie}
      </aside>

      {/* Menú plegado (escritorio): barra angosta con el ícono de cada opción */}
      <aside className={`zona-tinta hidden h-full w-[60px] shrink-0 flex-col items-center gap-0.5 overflow-y-auto sin-barra border-r border-line bg-surface py-2 ${plegado ? 'md:flex' : ''}`}
        style={{ paddingTop: 'calc(0.5rem + env(safe-area-inset-top, 0px))' }} aria-label="Menú"
        onMouseOver={apuntar} onFocus={apuntar} onMouseLeave={() => setPista(null)} onBlur={() => setPista(null)} onScroll={() => setPista(null)} onClick={() => setPista(null)}>
        <button onClick={alternar} aria-label="Mostrar el menú completo"
          className="mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-content-muted hover:bg-surface-3 hover:text-content">
          <PanelLeftOpen size={17} />
        </button>
        {menu.map((g, i) => (
          <div key={g.grupo || i} className={`flex flex-col gap-0.5 ${i ? 'mt-1 border-t border-line pt-1' : ''}`}>
            {g.items.map(o => (
              <Link key={o.href} href={o.href} aria-label={o.label} onClick={e => guardia(e, o.href)} aria-current={marcada(o) ? 'page' : undefined}
                className={`relative flex h-9 w-10 items-center justify-center rounded-lg transition ${
                  marcada(o) ? 'bg-surface-3 text-accent' : 'text-content-muted hover:bg-surface-3 hover:text-content'}`}>
                {marcada(o) && <span aria-hidden className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-innvolt" />}
                <o.icono size={18} aria-hidden />
              </Link>
            ))}
          </div>
        ))}
        <span className="flex-1" />
        <Link href="/mi-cuenta" onClick={e => guardia(e, '/mi-cuenta')} aria-label={`Mi cuenta · ${nombreVisible}`}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-innvolt text-xs font-bold text-innvolt-ink hover:brightness-95">{iniciales}</Link>
        <button onClick={salir} aria-label="Cerrar sesión"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-content-muted hover:bg-surface-3 hover:text-content">
          <LogOut size={16} />
        </button>
        {plegado && pista && (
          <span aria-hidden className="pointer-events-none fixed left-[66px] z-[300] -translate-y-1/2 whitespace-nowrap rounded-lg border border-line bg-surface-3 px-2.5 py-1.5 text-sm font-medium text-content shadow-pop"
            style={{ top: pista.y }}>{pista.texto}</span>
        )}
      </aside>

      {/* Columna de contenido */}
      <div className="flex h-full min-w-0 flex-1 flex-col">
        {/* Barra superior: dónde se está a la izquierda; avisos, tema y cuenta arriba a la derecha */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-3 md:px-5"
          style={{ minHeight: 56, paddingTop: 'env(safe-area-inset-top, 0px)' }}>
          <div className="flex min-w-0 items-center gap-2">
            <Link href={inicio} onClick={e => guardia(e, inicio)} aria-label="InnVolt — inicio" className={`toque shrink-0 ${plegado ? '' : 'md:hidden'}`}>
              <LogoImg height={22} />
            </Link>
            {aqui && (
              <p className="hidden min-w-0 truncate text-sm md:block">
                {aqui.ficha
                  ? <Link href={aqui.opcion.href} onClick={e => guardia(e, aqui.opcion.href)} className="text-content-muted hover:text-content">{aqui.opcion.label}</Link>
                  : lugar && <span className="text-content-muted">{lugar}</span>}
                {(aqui.ficha || lugar) && <span className="mx-2 text-content-muted">/</span>}
                <span className="font-medium text-content">{(aqui.ficha || aqui.opcion).label}</span>
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {!cargando && !error && <BotonCrear />}
            {!cargando && !error && <BuscadorGlobal paginas={paginas} />}
            {campana}
            <ThemeToggle />
            <Link href="/mi-cuenta" onClick={e => guardia(e, '/mi-cuenta')} title={`${nombreVisible} · Mi cuenta`} aria-label="Mi cuenta"
              className="ml-1 hidden h-9 w-9 items-center justify-center rounded-full bg-innvolt text-xs font-bold text-innvolt-ink transition hover:brightness-95 sm:flex">
              {iniciales}
            </Link>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto">
          <div style={{
            maxWidth: 1440, margin: '0 auto',
            padding: 'var(--page-px)',
            paddingBottom: 'calc(var(--page-pb) + env(safe-area-inset-bottom, 0px))',
          }}>
            {sinMigracion && (
              <div className="mb-3 flex items-start gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-content">
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-accent" />
                <span>Para activar usuarios, roles, auditoría y avisos falta ejecutar en Supabase el archivo <b>supabase_fase1_usuarios_permisos.sql</b>. Mientras tanto, todo funciona como antes.</span>
              </div>
            )}
            {contenido}
          </div>
        </main>

        {/* Barra de abajo (celular): lo de todos los días a un toque del pulgar */}
        {!cargando && !error && (
          <nav aria-label="Accesos" className="flex shrink-0 items-center border-t border-line bg-surface md:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
            {abajo.slice(0, 2).map(acceso)}
            <BotonCrear celular />
            {abajo.slice(2).map(acceso)}
            <button type="button" onClick={() => setAbierto(true)} aria-label="Abrir menú" className={claseAcceso(false)}><Menu size={21} aria-hidden />Menú</button>
          </nav>
        )}
      </div>

      {/* Cajón lateral (celular) */}
      {abierto && (
        <div className="fixed inset-0 z-[200] md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setAbierto(false)} />
          <aside className="zona-tinta absolute left-0 top-0 flex h-full w-72 max-w-[85vw] flex-col border-r border-line bg-surface"
            style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
            <div className="flex items-center justify-between">
              {marca}
              <button onClick={() => setAbierto(false)} aria-label="Cerrar menú"
                className="mr-3 flex h-9 w-9 items-center justify-center rounded-lg text-content hover:bg-surface-3">
                <X size={20} />
              </button>
            </div>
            {nav}
            {pie}
          </aside>
        </div>
      )}
    </div>
  );
}
