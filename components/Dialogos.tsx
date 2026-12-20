'use client';

/**
 * Diálogos propios en vez de los del navegador (confirm, prompt): se ven como el resto de la app,
 * funcionan igual en el celular, el botón dice lo que hace («Eliminar», no «Aceptar») y lo que
 * destruye va en rojo. Se usan como promesas, desde cualquier parte:
 *   if (!(await confirmar('¿Eliminar este gasto?'))) return;
 *   const motivo = await pedirTexto({ mensaje: '¿Por qué se anula?', obligatorio: true });
 * <DialogosRaiz /> va una vez en el armazón de la app. Sin él (el link público), se usan los del navegador.
 */

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { esPeligro, textoAceptar } from '@/lib/dialogos';
import s from './Dialogos.module.css';

type Base = { titulo?: string; mensaje: string; aceptar?: string; cancelar?: string; peligro?: boolean };
export type OpcionesConfirmar = Base;
export type OpcionesTexto = Base & {
  valor?: string; placeholder?: string; obligatorio?: boolean; largo?: boolean; maximo?: number;
};

type Pedido =
  | { tipo: 'confirmar'; o: OpcionesConfirmar; listo: (v: boolean) => void }
  | { tipo: 'texto'; o: OpcionesTexto; listo: (v: string | null) => void };

let mostrar: ((p: Pedido) => void) | null = null;

export function confirmar(o: string | OpcionesConfirmar): Promise<boolean> {
  const op = typeof o === 'string' ? { mensaje: o } : o;
  if (!mostrar) return Promise.resolve(window.confirm(op.mensaje));
  return new Promise(listo => mostrar!({ tipo: 'confirmar', o: op, listo }));
}

/** Pide un texto. null si se cancela (o si es obligatorio y queda vacío). */
export function pedirTexto(o: string | OpcionesTexto): Promise<string | null> {
  const op = typeof o === 'string' ? { mensaje: o } : o;
  if (!mostrar) return Promise.resolve(window.prompt(op.mensaje, op.valor ?? ''));
  return new Promise(listo => mostrar!({ tipo: 'texto', o: op, listo }));
}

export function DialogosRaiz() {
  const [cola, setCola] = useState<Pedido[]>([]);
  useEffect(() => {
    mostrar = p => setCola(c => [...c, p]);
    return () => { mostrar = null; };
  }, []);
  const actual = cola[0];
  if (!actual || typeof document === 'undefined') return null;
  const cerrar = (v: boolean | string | null) => {
    if (actual.tipo === 'confirmar') actual.listo(v === true);
    else actual.listo(typeof v === 'string' ? v : null);
    setCola(c => c.slice(1));
  };
  return createPortal(<Dialogo key={cola.length} pedido={actual} onCerrar={cerrar} />, document.body);
}

function Dialogo({ pedido, onCerrar }: { pedido: Pedido; onCerrar: (v: boolean | string | null) => void }) {
  const { o } = pedido;
  const esTexto = pedido.tipo === 'texto';
  const t = o as OpcionesTexto;
  const [valor, setValor] = useState(esTexto ? t.valor ?? '' : '');
  const caja = useRef<HTMLDivElement>(null);
  const idTitulo = useId(), idMensaje = useId();
  const peligro = o.peligro ?? esPeligro(o.mensaje);
  const falta = esTexto && !!t.obligatorio && !valor.trim();

  const aceptar = () => {
    if (!esTexto) { onCerrar(true); return; }
    if (falta) return;
    onCerrar(valor.trim() ? valor.trim() : (t.obligatorio ? null : ''));
  };

  // Al abrir: el foco en el campo o en el botón principal; al cerrar, vuelve a donde estaba.
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    const primero = caja.current?.querySelector<HTMLElement>('textarea, input, [data-principal]');
    primero?.focus();
    return () => { antes?.focus?.(); };
  }, []);

  // Esc cancela; Tab no sale del diálogo. Va antes que los atajos del resto de la app.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCerrar(esTexto ? null : false); return; }
      if (e.key !== 'Tab' || !caja.current) return;
      const f = Array.from(caja.current.querySelectorAll<HTMLElement>('button:not(:disabled), textarea, input'));
      if (!f.length) return;
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [esTexto, onCerrar]);

  // Sobre todo lo demás: se pregunta desde ventanas (9999), pantallas completas (10000) y fotos (10010).
  return (
    <div className="modal-overlay" style={{ zIndex: 10020 }} onMouseDown={e => { if (e.target === e.currentTarget) onCerrar(esTexto ? null : false); }}>
      <div ref={caja} className={`modal-box ${s.caja}`} role="alertdialog" aria-modal="true"
        aria-labelledby={o.titulo ? idTitulo : idMensaje} aria-describedby={o.titulo ? idMensaje : undefined}>
        {o.titulo && <p id={idTitulo} className={s.titulo}>{o.titulo}</p>}
        <p id={idMensaje} className={s.mensaje}>{o.mensaje}</p>
        {esTexto && (t.largo
          ? <textarea className="input" rows={3} value={valor} maxLength={t.maximo ?? 500} placeholder={t.placeholder}
              aria-label={o.titulo || o.mensaje} onChange={e => setValor(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); aceptar(); } }} />
          : <input className="input" value={valor} maxLength={t.maximo ?? 200} placeholder={t.placeholder}
              aria-label={o.titulo || o.mensaje} onChange={e => setValor(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); aceptar(); } }} />)}
        <div className={s.botones}>
          <button type="button" className="btn btn-ghost" onClick={() => onCerrar(esTexto ? null : false)}>{o.cancelar || 'Cancelar'}</button>
          <button type="button" data-principal className={`btn ${peligro ? s.peligro : 'btn-primary'}`} disabled={falta} onClick={aceptar}
            title={falta ? 'Escribe algo para seguir' : undefined}>
            {textoAceptar(o.mensaje, o.aceptar)}
          </button>
        </div>
      </div>
    </div>
  );
}
