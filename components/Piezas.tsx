'use client';

/**
 * Las piezas con que se arman las pantallas, para que todas se vean y se usen igual:
 *   Chip        el estado de algo (color + palabra; nunca solo el color)
 *   Cifras      los números de arriba (si filtran la lista, son botones)
 *   BarraLista  los filtros de una lista y su buscador (si lo tiene)
 *   Segmentos   filtros de una lista, con cuántos hay en cada uno
 *   Pestanas    las partes de una ficha (un trabajo, un cliente)
 *   Bloque      una tarjeta con título y su acción
 *   Fila        una línea de una lista: folio, título, detalle y lo de la derecha
 *   Vacio       cuando no hay nada: qué va ahí y cómo partir
 *   Datos       rótulo y valor, uno por línea (lo vacío no se muestra)
 *   Avance      barra de avance
 */

import Link from 'next/link';
import { Search, type LucideIcon } from 'lucide-react';
import s from './Piezas.module.css';

export function Chip({ color = 'var(--muted)', children, title }: { color?: string; children: React.ReactNode; title?: string }) {
  return <span className={s.chip} title={title} style={{ '--tono': color } as React.CSSProperties}>{children}</span>;
}

export const Cifras = ({ children }: { children: React.ReactNode }) => <div className={s.cifras}>{children}</div>;

export function Cifra({ titulo, valor, detalle, color, href, onClick, activa, title }: {
  titulo: React.ReactNode; valor: React.ReactNode; detalle?: React.ReactNode; color?: string;
  href?: string; onClick?: () => void; activa?: boolean; title?: string;
}) {
  const dentro = <>
    <span className={s.cifraTitulo}>{titulo}</span>
    <span className={s.cifraValor} style={color ? { color } : undefined}>{valor}</span>
    {detalle && <span className={s.cifraDetalle}>{detalle}</span>}
  </>;
  if (href) return <Link href={href} className={s.cifra} title={title}>{dentro}</Link>;
  if (onClick) return <button type="button" onClick={onClick} aria-pressed={!!activa} data-activa={!!activa} className={s.cifra} title={title}>{dentro}</button>;
  return <div className={s.cifra} title={title}>{dentro}</div>;
}

export function BarraLista({ busca, onBusca, placeholder = 'Buscar…', children }: {
  busca?: string; onBusca?: (v: string) => void; placeholder?: string; children?: React.ReactNode;
}) {
  return (
    <div className={s.barra}>
      {children}
      {onBusca && (
        <div className={s.busca}>
          <Search size={15} aria-hidden />
          <input className="input" type="search" value={busca} onChange={e => onBusca(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
        </div>
      )}
    </div>
  );
}

export function Segmentos<T extends string>({ opciones, valor, onCambio, etiqueta }: {
  opciones: { clave: T; texto: string; cuenta?: number }[]; valor: T; onCambio: (v: T) => void; etiqueta?: string;
}) {
  return (
    <div className={s.segmentos} role="group" aria-label={etiqueta || 'Filtrar'}>
      {opciones.map(o => (
        <button key={o.clave} type="button" className={s.segmento} aria-pressed={valor === o.clave} onClick={() => onCambio(o.clave)}>
          {o.texto}{o.cuenta !== undefined && <span className={s.cuenta}>{o.cuenta}</span>}
        </button>
      ))}
    </div>
  );
}

export function Pestanas<T extends string>({ opciones, valor, onCambio, etiqueta }: {
  opciones: { clave: T; texto: string; cuenta?: number }[]; valor: T; onCambio: (v: T) => void; etiqueta: string;
}) {
  return (
    <div className={s.pestanas} role="tablist" aria-label={etiqueta}>
      {opciones.map(o => (
        <button key={o.clave} type="button" role="tab" className={s.pestana} aria-selected={valor === o.clave} onClick={() => onCambio(o.clave)}>
          {o.texto}{!!o.cuenta && <span className={s.cuenta}>{o.cuenta}</span>}
        </button>
      ))}
    </div>
  );
}

export function Bloque({ titulo, accion, children, relleno }: { titulo: React.ReactNode; accion?: React.ReactNode; children: React.ReactNode; relleno?: boolean }) {
  return (
    <section className={`panel-y ${s.bloque}`}>
      <div className={s.bloqueCabeza}><h2>{titulo}</h2>{accion}</div>
      {relleno ? <div style={{ padding: '0.9rem 1rem' }}>{children}</div> : <div>{children}</div>}
    </section>
  );
}

export function Fila({ href, onClick, folio, icono, titulo, detalle, lado, acciones }: {
  href?: string; onClick?: () => void; folio?: React.ReactNode; icono?: React.ReactNode;
  titulo: React.ReactNode; detalle?: React.ReactNode; lado?: React.ReactNode;
  /** Botones de la fila: van fuera del enlace. */
  acciones?: React.ReactNode;
}) {
  const dentro = <>
    {icono}
    {folio && <span className={s.folio}>{folio}</span>}
    <span className={s.filaTexto}><span className={s.filaTitulo}>{titulo}</span>{detalle && <span className={s.filaDetalle}>{detalle}</span>}</span>
    {lado && <span className={s.filaLado}>{lado}</span>}
  </>;
  if (acciones) {
    return (
      <div className={s.fila}>
        {href ? <Link href={href} className={s.filaAbre}>{dentro}</Link>
          : onClick ? <button type="button" onClick={onClick} className={s.filaAbre}>{dentro}</button> : dentro}
        {acciones}
      </div>
    );
  }
  if (href) return <Link href={href} className={s.fila}>{dentro}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={s.fila}>{dentro}</button>;
  return <div className={s.fila}>{dentro}</div>;
}

export function Vacio({ icono: Icono, titulo, children, accion }: { icono?: LucideIcon; titulo: string; children?: React.ReactNode; accion?: React.ReactNode }) {
  return (
    <div className={s.vacio}>
      {Icono && <Icono size={26} aria-hidden />}
      <strong>{titulo}</strong>
      {children && <p>{children}</p>}
      {accion && <div>{accion}</div>}
    </div>
  );
}

export function Datos({ filas }: { filas: [string, React.ReactNode][] }) {
  return <dl className={s.datos}>{filas.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

export function Avance({ pct, color = 'var(--success)' }: { pct: number; color?: string }) {
  return <span className={s.avance} aria-hidden><span style={{ width: `${Math.min(Math.max(pct, 0), 100)}%`, background: color }} /></span>;
}
