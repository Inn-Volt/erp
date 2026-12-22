'use client';

/**
 * Cotización rápida (fase 27b): un trabajo típico en pocos pasos, todos opcionales menos el título.
 *   1. Trabajo: título y tipo de trabajo.
 *   2. Tiempo: quiénes del equipo y cuántos días (cada uno con lo que vale su hora).
 *   3. Materiales: una lista pegada (WhatsApp, correo, Excel) que se busca en la biblioteca, y/o un
 *      monto sin detalle.
 *   4. Terreno: días × lo que se gasta por día (de Mano de obra y costos) + traslados.
 *   5. Resultado: precio neto y con IVA y el semáforo de la hora propia; «Crear las partidas» las
 *      agrega a la cotización, donde se ajustan como cualquier otra.
 * Todo con la utilidad del proyecto; el precio sale de calcular(). Lógica en lib/cotizador/rapida.ts.
 */

import { useMemo, useState } from 'react';
import { Check, Search, Zap } from 'lucide-react';
import { Modal } from './ui';
import NumeroInput from '@/components/NumeroInput';
import { calcular, formatMonto, lineaFuera, lineasDeArticulo } from '@/lib/cotizador/calculo';
import { candidatos, parsearLista } from '@/lib/cotizador/pegarLista';
import { armarRapida, costoDiaRapida, esPropia, type PersonaRapida } from '@/lib/cotizador/rapida';
import { rentabilidad, textoSemaforo } from '@/lib/cotizador/rentabilidad';
import { TIPOS_TRABAJO, type UtilidadesProyecto } from '@/lib/cotizador/margenes';
import type { ArticuloCatalogo, Linea, Moneda, PartidaCot } from '@/lib/cotizador/tipos';
import { operacionDelDia } from '@/lib/costosEmpresa';
import type { CostosCotizar } from '@/hooks/useCostosCotizar';
import { formatCLP } from '@/utils';
import s from './CotizacionRapida.module.css';
import LoAprendido from './LoAprendido';


export default function CotizacionRapida({ catalogo, moneda, valorUf, utilidades, costos, tituloInicial, tipoInicial, onCrear, onCerrar }: {
  catalogo: ArticuloCatalogo[]; moneda: Moneda; valorUf?: number | null;
  utilidades: UtilidadesProyecto; costos: CostosCotizar;
  tituloInicial?: string; tipoInicial?: string | null;
  onCrear: (r: { partidas: PartidaCot[]; items: Linea[]; titulo: string; tipo_trabajo: string | null }) => void;
  onCerrar: () => void;
}) {
  const [titulo, setTitulo] = useState(tituloInicial || '');
  const [tipo, setTipo] = useState(tipoInicial || '');
  const [personas, setPersonas] = useState<PersonaRapida[]>(costos.equipo);
  const [lista, setLista] = useState('');
  const [materiales, setMateriales] = useState<Linea[]>([]);
  const [sinDetalle, setSinDetalle] = useState(0);
  const [diasTerreno, setDiasTerreno] = useState<number | null>(null);
  const [porDiaFijado, setPorDia] = useState<number | null>(null);
  const [traslados, setTraslados] = useState(0);
  const catMap = useMemo(() => new Map(catalogo.map(a => [a.id, a])), [catalogo]);

  const setPersona = (id: string, patch: Partial<PersonaRapida>) => setPersonas(ps => ps.map(p => (p.id === id ? { ...p, ...patch } : p)));
  const diasMax = Math.max(0, ...personas.map(p => p.dias || 0));
  const dias = diasTerreno ?? diasMax;
  const porDia = porDiaFijado ?? operacionDelDia(costos.operacion, personas.filter(p => p.dias > 0).length);

  const buscarLista = () => {
    const nuevas: Linea[] = [];
    for (const fila of parsearLista(lista)) {
      const a = candidatos(fila.texto, catalogo, 1)[0];
      if (a && a.precio_venta !== null) nuevas.push(...lineasDeArticulo(a, fila.cantidad || 1, { id: '', tipo: 'venta' }, catMap, moneda, valorUf));
      else nuevas.push({ ...lineaFuera(fila.texto, ''), cantidad: fila.cantidad || 1 });
    }
    setMateriales(m => [...m, ...nuevas]);
    setLista('');
  };

  const r = useMemo(() => {
    const mats = [...materiales, ...(sinDetalle > 0 ? [{ ...lineaFuera('Materiales', ''), unidad: 'global', costo: sinDetalle }] : [])];
    const armado = armarRapida({
      titulo, personas, materiales: mats, operacion: { dias, porDia, traslados },
      utilidades, moneda, valorUf,
    });
    const calc = calcular(armado.items, armado.partidas, moneda, valorUf);
    const rent = rentabilidad({ resultado: calc, lineas: armado.items, partidas: armado.partidas, modelo: costos.modelo, valorHora: costos.valorHora, utilidades, aPesos: moneda === 'UF' ? Number(valorUf) || 1 : 1 });
    return { armado, calc, rent };
  }, [titulo, personas, materiales, sinDetalle, dias, porDia, traslados, utilidades, costos, moneda, valorUf]);

  const sinPrecio = materiales.filter(l => l.fuera && !l.itemId && !(l.costo > 0)).length;
  const crear = () => onCrear({ ...r.armado, titulo: titulo.trim(), tipo_trabajo: tipo || null });

  return (
    <Modal titulo={<><Zap size={15} /> Cotización rápida</>} onCerrar={onCerrar} ancho={680} pie={<>
      <button className="btn btn-ghost" onClick={onCerrar}>Cancelar</button>
      <button className="btn btn-primary" disabled={!titulo.trim() || !r.armado.items.length} onClick={crear}><Check size={14} /> Crear las partidas</button>
    </>}>
      <section className={s.paso}>
        <h3>1. Trabajo</h3>
        <div className={s.grilla}>
          <label className={s.campo}><span className="label-muted">Título *</span>
            <input className="input" value={titulo} autoFocus maxLength={120} onChange={e => setTitulo(e.target.value)} placeholder="Tablero y canalización departamento" /></label>
          <label className={s.campo}><span className="label-muted">Tipo de trabajo</span>
            <select className="input" value={tipo} onChange={e => setTipo(e.target.value)}>
              <option value="">Sin elegir</option>{TIPOS_TRABAJO.map(t => <option key={t} value={t}>{t}</option>)}</select></label>
        </div>
      </section>

      <section className={s.paso}>
        <h3>2. Tiempo</h3>
        {personas.length === 0 ? <p className={s.nota}>Sin equipo con costos: agrégalo en Mano de obra y costos (o ponla después en la partida).</p>
          : personas.map(p => (
            <div key={p.id} className={s.persona}>
              <span className={s.nombre}>{p.nombre}<small>{esPropia(p) ? 'del equipo' : p.tipo} · {formatCLP(costoDiaRapida(p))} el día</small></span>
              <label className={s.mini}><span>Días</span>
                <NumeroInput className="input input-sm" min={0} decimales={1} mostrarCero value={p.dias} onChange={v => setPersona(p.id, { dias: Math.max(0, v || 0) })} ariaLabel={`Días de ${p.nombre}`} /></label>
              {esPropia(p) && (
                <label className={s.mini}><span>h/día</span>
                  <NumeroInput className="input input-sm" min={1} max={12} decimales={1} value={p.horasDia} onChange={v => setPersona(p.id, { horasDia: v || 8 })} ariaLabel={`Horas por día de ${p.nombre}`} /></label>
              )}
            </div>
          ))}
      </section>

      <section className={s.paso}>
        <h3>3. Materiales</h3>
        <textarea aria-label="Materiales, uno por línea" className="input" rows={3} value={lista} onChange={e => setLista(e.target.value)}
          placeholder={'Pega una lista (una cosa por línea):\n12 enchufes dobles\ntablero 12 polos x 1'} />
        <div className={s.acciones}>
          <button type="button" className="btn btn-ghost btn-sm" disabled={!lista.trim()} onClick={buscarLista}><Search size={13} /> Buscar en la biblioteca</button>
          <label className={s.mini}><span>Sin detalle</span>
            <NumeroInput className="input input-sm" prefijo="$" min={0} value={sinDetalle || null} placeholder="0" onChange={v => setSinDetalle(Math.max(0, v || 0))} ariaLabel="Materiales sin detalle" /></label>
        </div>
        {materiales.length > 0 && (
          <ul className={s.lista}>
            {materiales.map(l => (
              <li key={l.id}>
                <span>{l.cantidad} × {l.descripcion}{l.fuera && !l.itemId ? <em> · no está en la biblioteca: ponle costo en la partida</em> : ''}</span>
                <button type="button" className="btn btn-ghost btn-xs" aria-label={`Quitar ${l.descripcion}`} onClick={() => setMateriales(m => m.filter(x => x.id !== l.id))}>Quitar</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={s.paso}>
        <h3>4. Terreno</h3>
        <div className={s.grilla}>
          <label className={s.campo}><span className="label-muted">Días en terreno</span>
            <NumeroInput className="input" min={0} decimales={1} mostrarCero value={dias} onChange={v => setDiasTerreno(Math.max(0, v || 0))} /></label>
          <label className={s.campo}><span className="label-muted">Gasto por día</span>
            <NumeroInput className="input" prefijo="$" min={0} value={porDia} onChange={v => setPorDia(Math.max(0, v || 0))} /></label>
          <label className={s.campo}><span className="label-muted">Traslados</span>
            <NumeroInput className="input" prefijo="$" min={0} value={traslados || null} placeholder="0" onChange={v => setTraslados(Math.max(0, v || 0))} /></label>
        </div>
      </section>

      <section className={`${s.paso} ${s.resultado}`}>
        <h3>5. Resultado</h3>
        <p className={s.total}>Neto <b>{formatMonto(r.calc.totales.neto, moneda)}</b> · con IVA <b>{formatMonto(r.calc.totales.total, moneda)}</b></p>
        {r.rent.precioHoraPropia !== null && r.rent.semaforoHoras
          ? <p className={`${s.semaforo} ${s[r.rent.semaforoHoras]}`}>Cobras {formatCLP(r.rent.precioHoraPropia)} la hora ({r.rent.horasPropias} h). {textoSemaforo(r.rent)}.</p>
          : <p className={s.nota}>Pon los días de alguien del equipo para ver a cuánto queda la hora.</p>}
        {sinPrecio > 0 && <p className={s.nota}>{sinPrecio} material{sinPrecio === 1 ? '' : 'es'} sin costo: complétalo{sinPrecio === 1 ? '' : 's'} en la partida.</p>}
        <LoAprendido tipoTrabajo={tipo || null} />
        <p className={s.nota}>Con la utilidad del proyecto; después se ajusta por partida o por ítem.</p>
      </section>
    </Modal>
  );
}
