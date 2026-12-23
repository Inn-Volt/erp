/**
 * Las piezas de las páginas que ve el cliente sin sesión: la cotización (/c/<token>) y la propuesta de
 * visita técnica (/v/<token>). Diseño fijo en claro, como el PDF, aparte del tema del ERP.
 */

import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Download, Loader2, Mail, MessageCircle } from 'lucide-react';
import { logoDocumento } from '@/lib/logoMarca';
import type { PasoPortal } from '@/lib/portalVisita';
import type { CotizacionPublica } from '@/types/publico';
import type { EmpresaInfo } from '@/types';

export const C = {
  bg: '#f6f4ee', paper: '#ffffff', ink: '#1a1813', muted: '#5f5b50', faint: '#716c60',
  line: '#e3dfd4', dark: '#1a1813', spark: '#f6c21c', ok: '#15803d', okBg: '#ecfdf3', bad: '#b91c1c', badBg: '#fef2f2',
};
export const input: React.CSSProperties = { width: '100%', padding: '11px 12px', border: `1px solid ${C.line}`, borderRadius: 8, fontSize: 15, color: C.ink, background: '#fff', outline: 'none', fontFamily: 'inherit' };
export const btnPrim: React.CSSProperties = { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 10, border: 'none', background: C.dark, color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer' };
export const btnSec: React.CSSProperties = { ...btnPrim, background: '#fff', color: C.ink, border: `1px solid ${C.line}` };

const rotulo: React.CSSProperties = { fontSize: 12, fontWeight: 800, letterSpacing: 1.6, textTransform: 'uppercase', color: C.ink };

export function Tarjeta({ children, titulo }: { children: React.ReactNode; titulo?: string }) {
  return (
    <section style={{ background: C.paper, border: `1px solid ${C.line}`, borderRadius: 12, padding: '18px 18px', marginBottom: 12 }}>
      {titulo && <p style={{ ...rotulo, marginBottom: 10 }}>{titulo}</p>}
      {children}
    </section>
  );
}

/** Un texto largo que se abre al tocarlo. */
export function TarjetaPlegable({ titulo, abierta, onAlternar, children }: { titulo: string; abierta: boolean; onAlternar: () => void; children: React.ReactNode }) {
  return (
    <Tarjeta>
      <button type="button" onClick={onAlternar} aria-expanded={abierta}
        style={{ width: '100%', minHeight: 32, display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: C.ink }}>
        <span style={rotulo}>{titulo}</span>
        {abierta ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
      </button>
      {abierta && <div style={{ marginTop: 12 }}>{children}</div>}
    </Tarjeta>
  );
}

const TONOS = {
  ok: { background: C.okBg, borderColor: `${C.ok}33`, color: C.ok },
  mal: { background: C.badBg, borderColor: `${C.bad}33`, color: C.bad },
  aviso: { background: '#fffbea', borderColor: '#f5d97a', color: '#7a5b00' },
  gris: { background: '#f4f4f4', borderColor: C.line, color: C.muted },
};
/** En qué está el documento: aceptado, vencido, por responder… */
export function Estado({ tono, icono, children }: { tono: keyof typeof TONOS; icono?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ borderWidth: 1, borderStyle: 'solid', ...TONOS[tono], borderRadius: 12, padding: 14, marginBottom: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
      {icono && <span style={{ display: 'flex', flexShrink: 0 }}>{icono}</span>}<span>{children}</span>
    </div>
  );
}

/** En qué va lo del cliente, paso a paso: lo hecho, lo que sigue y lo que falta. */
export function Seguimiento({ pasos }: { pasos: PasoPortal[] }) {
  const sigue = pasos.findIndex(p => !p.hecho);
  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {pasos.map((p, i) => (
        <li key={p.clave} aria-current={i === sigue ? 'step' : undefined} style={{ display: 'flex', gap: 12 }}>
          <span aria-hidden style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 }}>
            {p.hecho ? <CheckCircle2 size={20} color={C.ok} />
              : <span style={{ width: 16, height: 16, margin: 2, borderRadius: '50%', border: `2px solid ${i === sigue ? C.ink : C.line}`, background: i === sigue ? C.spark : 'transparent' }} />}
            {i < pasos.length - 1 && <span style={{ width: 2, flex: 1, minHeight: 14, background: p.hecho ? C.ok : C.line, margin: '3px 0' }} />}
          </span>
          <span style={{ paddingBottom: i < pasos.length - 1 ? 14 : 0, fontSize: 14, lineHeight: 1.45 }}>
            <strong style={{ display: 'block', color: p.hecho || i === sigue ? C.ink : C.muted }}>{p.titulo}</strong>
            <span style={{ color: C.muted }}>{p.detalle}</span>
            {p.enlace && <a href={p.enlace} style={{ display: 'block', marginTop: 4, padding: '6px 0', color: C.ink, fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: 3 }}>Ver la cotización</a>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Mientras carga, o si no se pudo abrir. */
export function Espera({ error }: { error: string }) {
  return (
    <main style={{ minHeight: '100svh', background: C.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      {error ? (
        <div style={{ background: C.paper, border: `1px solid ${C.line}`, borderRadius: 12, padding: 28, maxWidth: 420, textAlign: 'center' }}>
          <AlertTriangle size={30} color={C.bad} />
          <p style={{ marginTop: 10, color: C.ink, fontWeight: 700 }}>{error}</p>
        </div>
      ) : <Loader2 size={28} className="iv-spin" color={C.ink} />}
    </main>
  );
}

/** La hoja: la franja de la marca, el logo y, a la derecha, qué documento es. `conBarra`: deja lugar para la barra fija de abajo. */
export function Hoja({ empresa, titulo, detalle, conBarra, children, fuera }: {
  empresa: EmpresaInfo; titulo: string; detalle: string; conBarra: boolean; children: React.ReactNode; fuera?: React.ReactNode;
}) {
  const logo = logoDocumento(empresa);
  return (
    <main style={{ minHeight: '100svh', background: C.bg, color: C.ink, fontFamily: 'var(--font-body, system-ui, -apple-system, Segoe UI, Roboto, sans-serif)', paddingBottom: conBarra ? 96 : 24 }}>
      <div style={{ display: 'flex', height: 5 }}><div style={{ flex: 1, background: C.ink }} /><div style={{ width: 90, background: C.spark }} /></div>
      <div style={{ maxWidth: 760, margin: '0 auto', padding: '18px 14px 0' }}>
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px 12px', marginBottom: 14, flexWrap: 'wrap' }}>
          {logo ? <img src={logo} alt={empresa.nombre} style={{ height: 30, width: 'auto', maxWidth: '70vw' }} /> : <strong style={{ fontSize: 20 }}>{empresa.nombre}</strong>}
          <div style={{ fontSize: 12, color: C.muted }}>
            <div style={{ fontWeight: 800, color: C.ink, fontSize: 15 }}>{titulo}</div>
            <div>{detalle}</div>
          </div>
        </header>
        {children}
      </div>
      {fuera}
    </main>
  );
}

/** Barra fija de acciones (celular): aceptar es la acción principal. */
export function BarraFija({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, background: 'rgba(255,255,255,0.97)', borderTop: `1px solid ${C.line}`, padding: '10px 14px calc(10px + env(safe-area-inset-bottom, 0px))', zIndex: 20 }}>
      <div style={{ maxWidth: 760, margin: '0 auto', display: 'flex', gap: 8 }}>{children}</div>
    </div>
  );
}

/** El botón verde que acepta. */
export function BotonAceptar({ children, onClick, disabled, enviando }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; enviando?: boolean }) {
  return (
    <button type="button" style={{ ...btnPrim, background: C.ok, opacity: disabled ? 0.5 : 1 }} disabled={disabled || enviando} onClick={onClick}>
      {enviando ? <Loader2 size={18} className="iv-spin" /> : <CheckCircle2 size={18} />} {children}
    </button>
  );
}

/** A quién escribirle: quien lo atiende (si tiene teléfono) o la empresa. `asunto`: de qué documento se trata. */
export function Contacto({ vendedor, empresa, asunto, sobre, descargar, descargando }: {
  vendedor: CotizacionPublica['vendedor']; empresa: EmpresaInfo; asunto: string; sobre: string; descargar: () => void; descargando: boolean;
}) {
  const tel = (vendedor?.telefono || empresa.telefono || '').replace(/\D/g, '');
  const wa = tel ? `https://wa.me/${tel.startsWith('56') ? tel : '56' + tel}?text=${encodeURIComponent(`Hola, tengo una consulta sobre ${sobre}.`)}` : '';
  const correo = vendedor?.email || empresa.email;
  return (
    <Tarjeta titulo="¿Dudas?">
      {vendedor?.nombre && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <span style={{ width: 42, height: 42, borderRadius: '50%', background: C.spark, color: C.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, flexShrink: 0 }}>
            {vendedor.nombre.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase()}
          </span>
          <span>
            <span style={{ display: 'block', fontSize: 12, color: C.faint }}>Te atiende</span>
            <span style={{ display: 'block', fontWeight: 700 }}>{vendedor.nombre}</span>
            {vendedor.cargo && <span style={{ display: 'block', fontSize: 13, color: C.muted }}>{vendedor.cargo}</span>}
          </span>
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {wa && <a href={wa} target="_blank" rel="noreferrer" style={{ ...btnSec, flex: '1 1 160px', textDecoration: 'none', background: '#1f8f4e', color: '#fff', border: 'none' }}><MessageCircle size={18} /> WhatsApp</a>}
        {correo && <a href={`mailto:${correo}?subject=${encodeURIComponent(asunto)}`} style={{ ...btnSec, flex: '1 1 160px', textDecoration: 'none' }}><Mail size={18} /> Correo</a>}
        <button type="button" onClick={descargar} disabled={descargando} style={{ ...btnSec, flex: '1 1 160px' }}>
          {descargando ? <Loader2 size={18} className="iv-spin" /> : <Download size={18} />} Descargar PDF
        </button>
      </div>
      <p style={{ fontSize: 12, color: C.faint, marginTop: 10 }}>{empresa.nombre}{empresa.rut ? ` · RUT ${empresa.rut}` : ''}{empresa.telefono ? ` · ${empresa.telefono}` : ''}</p>
    </Tarjeta>
  );
}

/** Un problema al descargar o responder: se dice en la misma página. */
export function Aviso({ texto, onCerrar }: { texto: string; onCerrar: () => void }) {
  if (!texto) return null;
  return (
    <div role="alert" style={{ position: 'fixed', left: 12, right: 12, bottom: 'calc(84px + env(safe-area-inset-bottom))', zIndex: 60, maxWidth: 560, margin: '0 auto',
      display: 'flex', alignItems: 'flex-start', gap: 10, background: C.badBg, color: C.bad, border: `1px solid ${C.bad}33`, borderRadius: 12, padding: '12px 14px',
      boxShadow: '0 8px 24px rgba(26,24,19,0.15)', fontSize: 14, lineHeight: 1.45 }}>
      <span style={{ flex: 1 }}>{texto}</span>
      <button type="button" onClick={onCerrar} aria-label="Cerrar aviso"
        style={{ background: 'none', border: 'none', color: C.bad, cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: 0 }}>×</button>
    </div>
  );
}
