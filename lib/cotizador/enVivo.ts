/**
 * Una cotización entre varios (fase 43): qué cambió, cómo se aplica en la pantalla del otro y cómo se
 * juntan dos versiones sin que nadie pise a nadie. Sin React ni Supabase (pruebas: tests/unit/enVivo.test.ts).
 *
 *  · Un cambio es lo mínimo: un campo de la cotización («c:titulo»), un campo de una línea
 *    («i:<id>:cantidad»), una línea entera que entra o sale («i:<id>») o el orden de las líneas («o:i»).
 *    Así, dos personas en líneas distintas —o en columnas distintas de la misma— no se estorban.
 *  · Si las dos cambian lo mismo a la vez, queda lo último: cada cambio lleva un número que crece (y quién
 *    lo hizo, para desempatar), y todos los equipos eligen el mismo. Lo que se quita, queda quitado.
 *  · `juntar` hace lo mismo al guardar: si otro guardó entre medio, a lo suyo se le suma solo lo mío.
 */

import type { CotizacionDoc, Linea, PartidaCot, Seccion } from './tipos';

/** `k`: qué cambió. `v`: cómo queda (null: se quitó). */
export interface Cambio { k: string; v: unknown }

/** Lo que se comparte de la cotización, con el lugar de la pantalla donde se edita. */
const CAMPOS = {
  titulo: 'titulo', cliente_id: 'cliente', sucursal_id: 'cliente', contacto_id: 'cliente', vendedor_id: 'cliente', empresa_id: 'cliente',
  proyecto_id: 'cliente', incluir_fotos: 'cliente', plantilla_id: 'plantilla', plantilla_version: 'plantilla', moneda: 'cotizacion',
  valor_uf: 'cotizacion', fecha_valor_uf: 'cotizacion', que_ve_cliente: 'cotizacion', valida_hasta: 'cotizacion', valida_hasta_a_mano: 'cotizacion',
  plan_cobro: 'cotizacion', utilidades: 'cotizacion', tipo_trabajo: 'cotizacion', gente: 'cotizacion', titulo_valorizacion: 'valorizacion',
  descripcion_general: 'descripcion', aclaraciones: 'aclaraciones',
} as const satisfies Partial<Record<keyof CotizacionDoc, string>>;
type Campo = keyof typeof CAMPOS;
const NOMBRES = Object.keys(CAMPOS) as Campo[];

/** Las listas: cada elemento se reconoce por su id y viaja por separado. */
type Elemento = Record<string, unknown>;
const LISTAS = [
  { clave: 'p', campo: 'partidas', id: 'id' },
  { clave: 'i', campo: 'items', id: 'id' },
  { clave: 's', campo: 'secciones', id: 'clave' },
] as const;
type Lista = (typeof LISTAS)[number];

const idDe = (l: Lista, x: Elemento) => String(x[l.id] ?? '');
const elementos = (doc: CotizacionDoc, l: Lista) => (doc[l.campo] || []) as unknown as Elemento[];

/** Iguales por contenido: vacío es vacío (undefined o null) y el orden de las claves no importa (la base las reordena). */
export function iguales(a: unknown, b: unknown): boolean {
  if (a === b || ((a ?? null) === null && (b ?? null) === null)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => iguales(x, b[i]));
  const x = a as Elemento, y = b as Elemento;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every(k => iguales(x[k], y[k]));
}

/** Lo que hay que cambiarle a `antes` para que quede como `ahora`. */
export function diferencias(antes: CotizacionDoc, ahora: CotizacionDoc): Cambio[] {
  if (antes === ahora) return [];
  const out: Cambio[] = [];
  for (const c of NOMBRES) {
    if (iguales(antes[c], ahora[c])) continue;
    out.push({ k: `c:${c}`, v: ahora[c] ?? null });
    // Con el cliente van sus datos: el otro equipo puede no tenerlo en su lista (recién creado).
    if (c === 'cliente_id') out.push({ k: 'c:clientes', v: ahora.clientes ?? null });
  }
  for (const l of LISTAS) {
    const a = elementos(antes, l), b = elementos(ahora, l);
    if (a === b) continue;
    const previos = new Map(a.map(x => [idDe(l, x), x]));
    const ids = b.map(x => idDe(l, x));
    const quedan = new Set(ids);
    for (const id of previos.keys()) if (!quedan.has(id)) out.push({ k: `${l.clave}:${id}`, v: null });
    for (const x of b) {
      const id = idDe(l, x), y = previos.get(id);
      if (!y) { out.push({ k: `${l.clave}:${id}`, v: x }); continue; }
      if (x === y) continue;
      for (const f of new Set([...Object.keys(x), ...Object.keys(y)])) if (!iguales(x[f], y[f])) out.push({ k: `${l.clave}:${id}:${f}`, v: x[f] ?? null });
    }
    if (a.length !== b.length || a.some((x, i) => idDe(l, x) !== ids[i])) out.push({ k: `o:${l.clave}`, v: ids });
  }
  return out;
}

/** La clave en partes: «i:<id>:cantidad» → lista, id y campo. */
function partes(k: string): { tipo: string; id: string; campo: string | null } {
  const [tipo, id = '', ...campo] = k.split(':');
  return { tipo, id, campo: campo.length ? campo.join(':') : null };
}

/** `doc` con esos cambios. Lo de una línea que ya no está se ignora; si nada cambia, devuelve el mismo `doc`. */
export function aplicar(doc: CotizacionDoc, cambios: Cambio[]): CotizacionDoc {
  if (!cambios.length) return doc;
  const out = { ...doc } as CotizacionDoc & Elemento;
  let cambio = false;
  const campos = cambios.filter(c => c.k.startsWith('c:'));
  for (const { k, v } of campos) {
    const f = partes(k).id;
    if ((f !== 'clientes' && !(f in CAMPOS)) || iguales(out[f], v)) continue;
    out[f] = v; cambio = true;
  }
  for (const l of LISTAS) {
    const suyos = cambios.filter(c => c.k.startsWith(`${l.clave}:`));
    const orden = cambios.filter(c => c.k === `o:${l.clave}`).at(-1)?.v as string[] | undefined;
    if (!suyos.length && !orden) continue;
    const antes = elementos(doc, l);
    // Un Map conserva el orden: lo nuevo entra al final y, si viene el orden, se acomoda después.
    const m = new Map(antes.map(x => [idDe(l, x), x]));
    for (const { k, v } of suyos) {
      const { id, campo } = partes(k);
      if (campo === null) { if (v) m.set(id, v as Elemento); else m.delete(id); continue; }
      const x = m.get(id);
      if (x && !iguales(x[campo], v)) m.set(id, { ...x, [campo]: v });
    }
    // Lo que el orden no nombra (lo agregó otro al mismo tiempo) queda al final, como estaba.
    const ids = orden ? [...orden.filter(id => m.has(id)), ...[...m.keys()].filter(id => !orden.includes(id))] : [...m.keys()];
    const despues = [...new Set(ids)].map(id => m.get(id)!);
    if (despues.length === antes.length && despues.every((x, i) => x === antes[i])) continue;
    (out as Elemento)[l.campo] = despues as unknown as (Linea | PartidaCot | Seccion)[]; cambio = true;
  }
  return cambio ? out : doc;
}

/** Dos versiones que salieron de `base`: a la de otro se le suma solo lo que cambié yo. */
export const juntar = (base: CotizacionDoc, mia: CotizacionDoc, ajena: CotizacionDoc): CotizacionDoc => aplicar(ajena, diferencias(base, mia));

/** Dónde se ve un cambio en la pantalla (el `data-vivo` de esa zona); null: en ninguna parte en especial. */
export function lugarDe(k: string): string | null {
  const { tipo, id, campo } = partes(k);
  if (tipo === 'c') return id in CAMPOS ? CAMPOS[id as Campo] : null;
  if (tipo === 'o') return null;
  return tipo === 'p' && campo === 'descripcion' ? `p:${id}:descripcion` : `${tipo}:${id}`;
}

// ── Quién cambió qué, y cuál queda ──
/** Un cambio con su número y su autor (el equipo, no la persona: alguien puede estar en dos). */
export interface Sellado extends Cambio { n: number; u: string }
/** Hasta qué número de cada autor se ha visto. */
export type Visto = Record<string, number>;

/** Lleva la cuenta de los cambios de todos los que están en la cotización. Uno por equipo y cotización. */
export class Registro {
  private reloj = 0;
  private sellos = new Map<string, { n: number; u: string }>();
  private vistos: Visto = {};
  private readonly yo: string;
  constructor(yo: string) { this.yo = yo; }

  /** Un número mayor que todos los vistos. */
  siguiente(): number { return ++this.reloj; }

  /** Lo que cambié yo, listo para mandar. */
  sellar(cambios: Cambio[]): Sellado[] {
    const n = this.siguiente();
    this.vistos[this.yo] = n;
    return cambios.map(c => { this.sellos.set(c.k, { n, u: this.yo }); return { ...c, n, u: this.yo }; });
  }

  /** De lo que llega, lo que queda: lo que no es más nuevo que lo que ya hay se descarta. */
  recibir(cambios: Sellado[]): Cambio[] {
    const ganan: Cambio[] = [];
    for (const { k, v, n, u } of cambios) {
      this.reloj = Math.max(this.reloj, n);
      this.vistos[u] = Math.max(this.vistos[u] || 0, n);
      const hay = this.sellos.get(k);
      if (hay && (hay.n > n || (hay.n === n && hay.u >= u))) continue;
      this.sellos.set(k, { n, u });
      ganan.push({ k, v });
    }
    return ganan;
  }

  /** Lo que aún no se guarda, para quien recién entra (lo guardado ya lo leyó de la base). */
  resumen(guardada: CotizacionDoc, doc: CotizacionDoc): Sellado[] {
    return diferencias(guardada, doc).flatMap(c => { const s = this.sello(c.k); return s ? [{ ...c, ...s }] : []; });
  }

  /** El sello de una clave; el campo de una línea que entró entera lleva el de esa línea. */
  private sello(k: string) {
    const { tipo, id, campo } = partes(k);
    const propio = this.sellos.get(k), entera = campo === null ? undefined : this.sellos.get(`${tipo}:${id}`);
    return propio && entera ? (propio.n >= entera.n ? propio : entera) : propio ?? entera;
  }

  visto(): Visto { return { ...this.vistos }; }

  /** ¿Cambió después de lo que alcanzó a ver quien guardó? Entonces sigue por guardar. */
  despuesDe(visto: Visto, k: string): boolean {
    const s = this.sello(k);
    return !s || s.n > (visto[s.u] || 0);
  }

  /** Un número que llegó sin cambios (dónde está alguien): los míos siguen después de él. */
  oir(n: number) { this.reloj = Math.max(this.reloj, n); }
}

/**
 * Otro guardó. Lo que quedó en la base (`ahora`) manda, también en lo que nadie alcanzó a avisar; de lo que
 * yo tenía sin guardar (contra `antes`, la base de hasta ahora) sigue solo lo que él no alcanzó a ver.
 */
export const alGuardarOtro = (registro: Registro, antes: CotizacionDoc, mia: CotizacionDoc, ahora: CotizacionDoc, visto: Visto): CotizacionDoc =>
  aplicar(ahora, diferencias(antes, mia).filter(c => registro.despuesDe(visto, c.k)));

/** Los cambios en grupos que caben en un mensaje (Supabase acepta hasta 256 KB por mensaje). */
export function enTandas<T>(cambios: T[], tope = 150_000): T[][] {
  const out: T[][] = [];
  let tanda: T[] = [], largo = 0;
  for (const c of cambios) {
    const n = JSON.stringify(c).length;
    if (tanda.length && largo + n > tope) { out.push(tanda); tanda = []; largo = 0; }
    tanda.push(c); largo += n;
  }
  if (tanda.length) out.push(tanda);
  return out;
}
