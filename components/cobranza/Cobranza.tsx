'use client';

/**
 * Finanzas → Cobranza (fase 25): cada trabajo aprobado con lo abonado, el saldo y lo atrasado según
 * su plan de cobro. Arriba: por cobrar, atrasado y lo cobrado este mes. Al tocar un trabajo se abre
 * su cuenta para registrar abonos (libres) o recordar el saldo por WhatsApp. Desde «Crear» se entra
 * con ?abono=1: primero se elige el trabajo y después se anota el abono.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Landmark, Wallet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { enlaceTrabajo } from '@/lib/enlaces';
import { useFase } from '@/lib/fases';
import { mesDe } from '@/lib/meses';
import { cuentaTrabajo, diasEntre, NOMBRE_ESTADO_CUENTA, type Cuenta } from '@/lib/cobranza';
import { enMonedaExtranjera } from '@/lib/cotizador/planCobro';
import { cobranzaService, ivaRatio, planDeTrabajo, totalPesos, type AjustesCobranza, type TrabajoCobranza } from '@/services/cobranza';
import { useValoresDia } from '@/hooks/useValoresDia';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import { Modal } from '@/components/cotizador/ui';
import { Avance, BarraLista, Chip, Cifra, Cifras, Fila, Segmentos, Vacio } from '@/components/Piezas';
import Conciliacion from '@/components/facturacion/Conciliacion';
import type { EmpresaInfo } from '@/types';
import { fechaLocal, formatCLP } from '@/utils';
import CuentaTrabajo, { COLOR_ESTADO, folioIV } from './CuentaTrabajo';
import RegistrarAbono from './RegistrarAbono';

type Filtro = 'con_saldo' | 'atrasados' | 'pagados' | 'todos';
const FILTROS: { clave: Filtro; texto: string; pasa: (c: Cuenta) => boolean }[] = [
  { clave: 'con_saldo', texto: 'Con saldo', pasa: c => c.saldo > 0 }, { clave: 'atrasados', texto: 'Atrasados', pasa: c => c.atrasado > 0 },
  { clave: 'pagados', texto: 'Pagados', pasa: c => c.saldo === 0 }, { clave: 'todos', texto: 'Todos', pasa: () => true },
];

export default function Cobranza() {
  const { puede } = usePermisos();
  const { error: toastError } = useToast();
  const fase15 = useFase(15);
  const puedeAnotar = puede('facturacion.gestionar');
  const [trabajos, setTrabajos] = useState<TrabajoCobranza[] | null>(null);
  const [abonos, setAbonos] = useState<{ cotizacion_id: string; fecha: string; monto: number }[]>([]);
  const [aj, setAj] = useState<AjustesCobranza | null>(null);
  const [empresa, setEmpresa] = useState<EmpresaInfo | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('con_saldo');
  const [busca, setBusca] = useState('');
  const [abierto, setAbierto] = useState<TrabajoCobranza | null>(null);
  const [conciliando, setConciliando] = useState(false);
  /** «Registrar un abono»: eligiendo el trabajo (true) o ya elegido (su id). */
  const [abono, setAbono] = useState<string | boolean>(false);
  const [buscaAbono, setBuscaAbono] = useState('');

  const cargar = useCallback(async () => {
    try {
      const [t, a, j] = await Promise.all([cobranzaService.trabajos(), cobranzaService.abonos(), cobranzaService.ajustes()]);
      setTrabajos(t); setAbonos(a); setAj(j);
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo cargar la cobranza'); setTrabajos([]); }
  }, [toastError]);
  useEffect(() => {
    cargar();
    supabase.from('empresas').select('*').limit(1).then(({ data }) => setEmpresa(((data || [])[0] as EmpresaInfo | undefined) || null));
  }, [cargar]);
  useEffect(() => {
    if (!puedeAnotar || new URLSearchParams(window.location.search).get('abono') !== '1') return;
    window.history.replaceState(null, '', '/facturacion');
    setAbono(true);
  }, [puedeAnotar]);

  const enMonedas = !!trabajos && !!aj && trabajos.some(t => planDeTrabajo(t, aj.plan).some(enMonedaExtranjera));
  const valores = useValoresDia(enMonedas) ?? undefined;
  const filas = useMemo(() => {
    if (!trabajos || !aj) return [];
    const porTrabajo = new Map<string, { fecha: string; monto: number }[]>();
    for (const a of abonos) porTrabajo.set(a.cotizacion_id, [...(porTrabajo.get(a.cotizacion_id) || []), a]);
    return trabajos.map(t => ({
      t, c: cuentaTrabajo({
        total: totalPesos(t), ivaRatio: ivaRatio(t), plan: planDeTrabajo(t, aj.plan), valores,
        abonos: porTrabajo.get(t.id) || [], terminado: t.trabajo_estado === 'terminado', ppmPct: aj.ppmPct,
      }),
    }));
  }, [trabajos, abonos, aj, valores]);

  if (!trabajos || !aj) return <div className="skeleton" style={{ height: 200 }} />;

  const hoy = fechaLocal();
  const mes = mesDe(hoy);
  const suma = (f: (c: Cuenta) => number) => filas.reduce((s, x) => s + f(x.c), 0);
  const con = (texto: string, t: TrabajoCobranza) => !texto.trim() || `${folioIV(t.folio)} ${t.titulo || ''} ${t.clientes?.nombre_cliente || ''}`.toLowerCase().includes(texto.trim().toLowerCase());
  const lista = filas.filter(({ t, c }) => FILTROS.find(f => f.clave === filtro)!.pasa(c) && con(busca, t))
    .sort((a, b) => b.c.atrasado - a.c.atrasado || b.c.saldo - a.c.saldo || b.t.folio - a.t.folio);
  const conSaldo = filas.filter(x => x.c.saldo > 0);
  const abonando = filas.find(x => x.t.id === abono);
  const cuentasConciliacion = conSaldo.map(({ t, c }) => ({ id: t.id, saldo: c.saldo, numero_factura: folioIV(t.folio), cliente: t.clientes?.nombre_cliente || null }));

  return (
    <div>
      {abierto && (
        <Modal titulo={`${folioIV(abierto.folio)} · ${abierto.titulo || 'Trabajo'}`} onCerrar={() => setAbierto(null)} ancho={600}
          pie={<Link className="btn btn-ghost" href={enlaceTrabajo(abierto.id)}>Ver el trabajo</Link>}>
          {abierto.clientes?.nombre_cliente && <span style={{ fontSize: 'var(--fs-md)', color: 'var(--muted)' }}>{abierto.clientes.nombre_cliente}</span>}
          <CuentaTrabajo cotId={abierto.id} trabajo={abierto} ajustes={aj} puedeAnotar={puedeAnotar} empresa={empresa} onCambio={cargar} />
        </Modal>
      )}
      {conciliando && <Conciliacion cuentas={cuentasConciliacion} onClose={() => setConciliando(false)} onCambio={cargar} />}

      {abono === true && (
        <Modal titulo="¿De qué trabajo es el abono?" onCerrar={() => setAbono(false)} ancho={560}>
          <div style={{ margin: '-1.1rem -1.25rem' }}>
            <BarraLista busca={buscaAbono} onBusca={setBuscaAbono} placeholder="Trabajo o cliente…" />
            {conSaldo.filter(x => con(buscaAbono, x.t)).map(({ t, c }) => (
              <Fila key={t.id} onClick={() => setAbono(t.id)} folio={folioIV(t.folio)} titulo={t.titulo || 'Trabajo'} detalle={t.clientes?.nombre_cliente || 'Sin cliente'}
                lado={<><b>{formatCLP(c.saldo)}</b><small style={{ color: 'var(--muted)' }}>saldo</small></>} />
            ))}
            {!conSaldo.some(x => con(buscaAbono, x.t)) && <Vacio icono={Wallet} titulo={conSaldo.length ? 'Ningún trabajo coincide' : 'Ningún trabajo tiene saldo pendiente'} />}
          </div>
        </Modal>
      )}
      {abonando && <RegistrarAbono cotId={abonando.t.id} folio={folioIV(abonando.t.folio)} saldo={abonando.c.saldo} atrasado={abonando.c.atrasado}
        ivaRatio={ivaRatio(abonando.t)} ppmPct={aj.ppmPct} onCerrar={() => setAbono(false)} onListo={() => { setAbono(false); cargar(); }} />}

      <Cifras>
        <Cifra titulo="Por cobrar" valor={formatCLP(suma(c => c.saldo))} detalle={conSaldo.length === 1 ? '1 trabajo con saldo' : `${conSaldo.length} trabajos con saldo`}
          onClick={() => setFiltro('con_saldo')} activa={filtro === 'con_saldo'} />
        <Cifra titulo="Atrasado" valor={formatCLP(suma(c => c.atrasado))} detalle="Lo que el plan ya esperaba" color={suma(c => c.atrasado) > 0 ? 'var(--danger)' : undefined}
          onClick={() => setFiltro('atrasados')} activa={filtro === 'atrasados'} />
        <Cifra titulo="Cobrado este mes" valor={formatCLP(abonos.filter(a => mesDe(a.fecha) === mes).reduce((s, a) => s + a.monto, 0))} />
      </Cifras>

      <section className="panel-y">
        <BarraLista busca={busca} onBusca={setBusca} placeholder="Buscar trabajo o cliente…">
          <Segmentos valor={filtro} onCambio={setFiltro} opciones={FILTROS.map(f => ({ clave: f.clave, texto: f.texto, cuenta: filas.filter(x => f.pasa(x.c)).length }))} />
          {fase15 && puedeAnotar && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConciliando(true)}><Landmark size={14} /> Conciliar con el banco</button>}
        </BarraLista>
        {lista.length === 0 ? <Vacio icono={Wallet} titulo={busca ? 'Ningún trabajo coincide' : filtro === 'con_saldo' ? 'Nadie te debe' : 'Nada en esta vista'}>
            {!busca && filtro === 'con_saldo' && 'Aquí aparecen los trabajos aprobados con saldo por cobrar.'}</Vacio>
          : lista.map(({ t, c }) => (
            <Fila key={t.id} onClick={() => setAbierto(t)} folio={folioIV(t.folio)} titulo={t.titulo || 'Trabajo'}
              detalle={<>{t.clientes?.nombre_cliente || 'Sin cliente'} · abonado {formatCLP(c.abonado)} de {formatCLP(c.total)}
                {c.ultimoAbono ? ` · último abono hace ${Math.max(diasEntre(c.ultimoAbono, hoy), 0)} d` : ''}
                <Avance pct={c.pct} color={COLOR_ESTADO[c.estado]} /></>}
              lado={<><b>{formatCLP(c.saldo > 0 ? c.saldo : c.abonado)}</b>
                {c.atrasado > 0 ? <Chip color="var(--danger)">Atrasado {formatCLP(c.atrasado)}</Chip> : <Chip color={COLOR_ESTADO[c.estado]}>{NOMBRE_ESTADO_CUENTA[c.estado]}</Chip>}</>} />
          ))}
      </section>
    </div>
  );
}
