'use client';

/**
 * Las explicaciones de la app están en `title` (salen al pasar el mouse). Con el dedo no existen,
 * así que en pantallas táctiles:
 *   · tocar un texto que tiene explicación la muestra en una burbuja;
 *   · mantener apretado (medio segundo) cualquier cosa con explicación, también un botón, la
 *     muestra sin apretar el botón.
 * La burbuja se va al tocar en otra parte, al desplazarse o sola a los 7 s. No muestra nada más;
 * va una vez en el armazón de la app. Con mouse no hace nada (el navegador ya muestra el title).
 */

import { useEffect } from 'react';
import s from './AyudaTactil.module.css';

// Lo que hace algo al tocarlo (también las filas que abren algo): ahí tocar no muestra la ayuda, mantener sí.
const INTERACTIVO = 'button, a, input, select, textarea, label, summary, [role="button"], [role="link"], [role="menuitem"], [tabindex="0"], [contenteditable="true"]';
const ESPERA_MS = 450;

function conAyuda(t: EventTarget | null): HTMLElement | null {
  const el = (t as Element | null)?.closest?.('[title]') as HTMLElement | null;
  return el && el.getAttribute('title')?.trim() ? el : null;
}

export default function AyudaTactil() {
  useEffect(() => {
    let burbuja: HTMLDivElement | null = null;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    let cierre: ReturnType<typeof setTimeout> | undefined;
    let inicio: { x: number; y: number } | null = null;
    let tactil = false;
    let tragarClic = false;

    const quitar = () => {
      clearTimeout(cierre);
      burbuja?.remove();
      burbuja = null;
    };
    const mostrar = (el: HTMLElement) => {
      quitar();
      const texto = el.getAttribute('title')?.trim();
      if (!texto) return;
      const b = document.createElement('div');
      b.className = s.burbuja;
      b.setAttribute('role', 'tooltip');
      b.textContent = texto;
      document.body.appendChild(b);
      // Arriba del elemento si cabe; si no, abajo. Sin salirse de la pantalla por los lados.
      const r = el.getBoundingClientRect();
      const ancho = b.offsetWidth, alto = b.offsetHeight;
      const x = Math.min(Math.max(8, r.left + r.width / 2 - ancho / 2), window.innerWidth - ancho - 8);
      const arriba = r.top - alto - 8;
      b.style.left = `${x}px`;
      b.style.top = `${arriba >= 8 ? arriba : r.bottom + 8}px`;
      burbuja = b;
      cierre = setTimeout(quitar, 7000);
    };

    const abajo = (e: PointerEvent) => {
      // Un toque nuevo: si el clic de la vez anterior nunca llegó (iPhone sobre texto), no se traga este.
      tragarClic = false;
      tactil = e.pointerType === 'touch' || e.pointerType === 'pen';
      if (burbuja && !(e.target as Element | null)?.closest?.(`.${s.burbuja}`)) quitar();
      clearTimeout(reloj);
      if (!tactil) return;
      const el = conAyuda(e.target);
      if (!el) return;
      inicio = { x: e.clientX, y: e.clientY };
      reloj = setTimeout(() => { mostrar(el); tragarClic = true; }, ESPERA_MS);
    };
    const mueve = (e: PointerEvent) => {
      if (inicio && Math.hypot(e.clientX - inicio.x, e.clientY - inicio.y) > 10) { clearTimeout(reloj); inicio = null; }
    };
    const arriba = () => { clearTimeout(reloj); inicio = null; };
    const clic = (e: MouseEvent) => {
      // Después de mantener apretado: el dedo al soltar no debe apretar el botón.
      if (tragarClic) { tragarClic = false; e.preventDefault(); e.stopPropagation(); return; }
      if (!tactil) return;
      const el = conAyuda(e.target);
      if (el && !(e.target as Element).closest(INTERACTIVO) && !el.closest(INTERACTIVO)) mostrar(el);
    };
    const menu = (e: Event) => { if (burbuja || tragarClic) e.preventDefault(); };

    document.addEventListener('pointerdown', abajo, true);
    document.addEventListener('pointermove', mueve, true);
    document.addEventListener('pointerup', arriba, true);
    document.addEventListener('pointercancel', arriba, true);
    document.addEventListener('click', clic, true);
    document.addEventListener('contextmenu', menu, true);
    window.addEventListener('scroll', quitar, true);
    return () => {
      quitar();
      clearTimeout(reloj);
      document.removeEventListener('pointerdown', abajo, true);
      document.removeEventListener('pointermove', mueve, true);
      document.removeEventListener('pointerup', arriba, true);
      document.removeEventListener('pointercancel', arriba, true);
      document.removeEventListener('click', clic, true);
      document.removeEventListener('contextmenu', menu, true);
      window.removeEventListener('scroll', quitar, true);
    };
  }, []);
  return null;
}
