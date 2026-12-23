/**
 * La empresa emisora (tabla `empresas`): la que firma las cotizaciones, las facturas, la cobranza y
 * los informes. Se edita en Configuración → Datos de la empresa (services/empresa.ts la guarda). Desde
 * la fase 33 hay una sola; mientras no se corra su SQL, la principal es la de InnVolt (por RUT o por
 * nombre) y, si no aparece, la primera por nombre.
 */

import { formatearRut, limpiarRut, rutValido } from '@/lib/rut';
import { INNVOLT_INFO, type EmpresaInfo } from '@/types';

export type DatosEmisora = Pick<EmpresaInfo, 'nombre' | 'rut' | 'giro' | 'direccion' | 'telefono' | 'email' | 'website'
  | 'banco' | 'tipo_cuenta' | 'cuenta_bancaria'>;

const CAMPOS: (keyof DatosEmisora)[] = ['nombre', 'rut', 'giro', 'direccion', 'telefono', 'email', 'website', 'banco', 'tipo_cuenta', 'cuenta_bancaria'];

/** Los datos de la app (types) para cuando la base aún no tiene emisora. */
export const EMISORA_POR_DEFECTO: DatosEmisora = {
  nombre: INNVOLT_INFO.nombre, rut: INNVOLT_INFO.rut, giro: INNVOLT_INFO.giro, direccion: INNVOLT_INFO.direccion,
  telefono: INNVOLT_INFO.telefono, email: INNVOLT_INFO.email, website: INNVOLT_INFO.web,
  banco: '', tipo_cuenta: '', cuenta_bancaria: '',
};

export function emisoraPrincipal(lista: EmpresaInfo[]): EmpresaInfo | null {
  const rutApp = limpiarRut(INNVOLT_INFO.rut);
  return lista.find(e => limpiarRut(e.rut || '') === rutApp) || lista.find(e => /innvolt/i.test(e.nombre || '')) || lista[0] || null;
}

/** Solo los campos editables, sin nulos (null = los de la app). */
export function datosDe(e: EmpresaInfo | null): DatosEmisora {
  if (!e) return { ...EMISORA_POR_DEFECTO };
  const x = {} as Record<keyof DatosEmisora, string>;
  for (const k of CAMPOS) x[k] = (e[k] ?? '') as string;
  return x;
}

/** La fila para guardar: exige razón social y un RUT válido (lo deja con puntos y guion); vacío = null. */
export function filaEmisora(d: DatosEmisora): Record<keyof DatosEmisora, string | null> {
  const nombre = (d.nombre || '').trim();
  if (!nombre) throw new Error('Falta la razón social.');
  if (!rutValido(d.rut)) throw new Error('Revisa el RUT de la empresa: el dígito verificador no calza.');
  const fila = {} as Record<keyof DatosEmisora, string | null>;
  for (const k of CAMPOS) fila[k] = (d[k] || '').trim() || null;
  fila.nombre = nombre;
  fila.rut = formatearRut(d.rut);
  return fila;
}

/** El «Importante» de la cotización y de la propuesta de visita: el propio, el de la empresa o el de siempre. */
export const textoImportante = (empresa: EmpresaInfo, propio?: string | null) => (propio || empresa.texto_importante || '').trim() ||
  `Todos los gastos o valores extraordinarios por factores externos a ${empresa.nombre} serán de responsabilidad de quien contrate los servicios; ${empresa.nombre} hará una cotización aparte por ellos.`;
