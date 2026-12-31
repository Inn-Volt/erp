'use client';

/**
 * Finanzas → Finanzas del mes (fase 41): todo lo que entra, lo que sale y los impuestos, en un solo lugar.
 *   · Mes: el resumen, los movimientos y las cuentas; desde aquí se registran los pagos y se planifica.
 *   · Año: mes a mes, con el impuesto anual que va quedando.
 *   · Libros: el libro de ventas y el de compras, para el contador.
 * Mes y Año muestran sueldos: los ve quien paga o configura. Libros, quien ve las compras o factura.
 * ?ver=ano|libros abre esa parte, ?mes=2026-12 ese mes y ?pagar=1 el registro de un pago.
 */

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CalendarPlus, ChevronLeft, ChevronRight, Download, HandCoins } from 'lucide-react';
import { confirmar } from '@/components/Dialogos';
import FaltaSQL from '@/components/FaltaSQL';
import NoCargo from '@/components/NoCargo';
import PageHeader from '@/components/PageHeader';
import { Pestanas } from '@/components/Piezas';
import RegistrarAbono from '@/components/cobranza/RegistrarAbono';
import AjustesFinanzas from '@/components/finanzas/AjustesFinanzas';
import Ano from '@/components/finanzas/Ano';
import Libros from '@/components/finanzas/Libros';
import Mes, { type Accion } from '@/components/finanzas/Mes';
import Planificar from '@/components/finanzas/Planificar';
import RegistrarPago from '@/components/finanzas/RegistrarPago';
import { descargarExcel } from '@/lib/excel';
import { faseAplicada } from '@/lib/fases';
import { hojasFinanzas, mesesFinanzas, type Movimiento } from '@/lib/finanzas';
import { finDeMes, mesDe, moverMes, nombreMes } from '@/lib/meses';
import { finanzasService, PERMISOS_FINANZAS, type CargaFinanzas } from '@/services/finanzas';
import { cargarLibros, hojasIva, hojasLibros } from '@/services/libros';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import { fechaLocal } from '@/utils';
import s from '@/components/finanzas/finanzas.module.css';

type Vista = 'mes' | 'ano' | 'libros';
type Ventana = Exclude<Accion, { que: 'cumplir' }> | { que: 'nuevo' | 'planificar' } | { que: 'cumplir' | 'abonar'; mov: Movimiento };

const SUBTITULO: Record<Vista, string> = {
  mes: 'Lo que entra, lo que sale y lo que hay que guardar para impuestos. Los abonos, las compras y los sueldos llegan solos.',
  ano: 'Mes a mes, con el impuesto que se declara en abril.',
  libros: 'Libro de ventas, libro de compras e IVA del mes, listos para el contador.',
};
const mensaje = (e: unknown) => (e as { message?: string } | null)?.message || '';

function Contenido() {
  const params = useSearchParams(), router = useRouter();
  const { puede, puedeAlguno } = usePermisos();
  const { success, error: toastError } = useToast();
  const actual = mesDe(fechaLocal());
  const verMes = puedeAlguno(PERMISOS_FINANZAS), verCompras = puedeAlguno(['compras.ver', 'compras.gestionar']);
  const vistas: { clave: Vista; texto: string }[] = [
    ...(verMes ? [{ clave: 'mes' as const, texto: 'Mes' }, { clave: 'ano' as const, texto: 'Año' }] : []),
    ...(verCompras || puede('facturacion.gestionar') ? [{ clave: 'libros' as const, texto: 'Libros' }] : []),
  ];
  const [pedida, setPedida] = useState<Vista>((params.get('ver') as Vista | null) ?? 'mes');
  const vista = vistas.some(v => v.clave === pedida) ? pedida : vistas[0]?.clave ?? 'libros';
  const [elegido, setElegido] = useState(/^\d{4}-\d{2}$/.test(params.get('mes') || '') ? params.get('mes')! : actual);
  const [fase, setFase] = useState<boolean | null>(null);
  const [carga, setCarga] = useState<CargaFinanzas | null>(null);
  const [ventana, setVentana] = useState<Ventana | null>(params.get('pagar') === '1' ? { que: 'nuevo' } : null);
  const [bajando, setBajando] = useState(false);
  const [fallo, setFallo] = useState(false);

  const cargar = useCallback(async () => {
    if (!verMes) return;
    setFallo(false);
    try {
      const ok = await faseAplicada(41);
      setFase(ok);
      if (ok) setCarga(await finanzasService.cargar(puede));
    } catch (e) { setFallo(true); toastError(`No se pudieron cargar las finanzas: ${mensaje(e)}`); }
  }, [verMes, puede, toastError]);
  useEffect(() => { cargar(); }, [cargar]);

  // Los libros se pueden mirar hacia atrás; las cuentas del mes, desde que se llevan y un año hacia adelante (el año, hasta hoy).
  const desde = carga?.datos.ajustes.desde;
  const hasta = vista !== 'mes' && elegido > actual ? actual : elegido;
  const mes = vista !== 'libros' && desde && hasta < desde ? desde : hasta;
  const ano = mes.slice(0, 4);
  const meses = useMemo(() => (carga ? mesesFinanzas(carga.datos, mes > actual ? mes : actual) : []), [carga, mes, actual]);
  const delMes = meses.find(m => m.mes === mes);
  const delAno = meses.filter(m => m.mes.startsWith(ano) && m.mes <= actual);
  const listo = () => { setVentana(null); cargar(); };

  const exportar = async () => {
    setBajando(true);
    try {
      const deAno = vista === 'ano' && delAno.length > 0;
      const rango = deAno ? { desde: `${delAno[0].mes}-01`, hasta: finDeMes(delAno[delAno.length - 1].mes) } : { desde: `${mes}-01`, hasta: finDeMes(mes) };
      const libros = await cargarLibros({ ...rango, verCompras });
      const propias = deAno ? delAno : delMes ? [delMes] : [];
      await descargarExcel([...(carga && propias.length ? hojasFinanzas(propias, carga.datos.ajustes) : hojasIva(libros)), ...hojasLibros(libros)], `Finanzas_${deAno ? ano : mes}.xlsx`);
    } catch (e) { toastError(`No se pudo armar el Excel: ${mensaje(e)}`); }
    finally { setBajando(false); }
  };

  const alActuar = async (a: Accion) => {
    if (a.que !== 'cumplir' || a.mov.tipo !== 'venta') { setVentana(a); return; }
    if (a.mov.cotizacion_id) { setVentana({ que: 'abonar', mov: a.mov }); return; }
    if (!(await confirmar({ titulo: '¿Ya llegó la plata?', mensaje: 'El abono se anota en Cobranza, en el trabajo que corresponde. Este plan se borra para no contarlo dos veces.', aceptar: 'Ir a Cobranza' }))) return;
    try { await finanzasService.eliminar(a.mov.id); router.push('/facturacion?abono=1'); }
    catch (e) { toastError(mensaje(e) || 'No se pudo borrar el plan'); }
  };
  /** El abono quedó en Cobranza: el plan ya no hace falta. */
  const llego = async (mov: Movimiento) => {
    try { await finanzasService.eliminar(mov.id); success('El plan se cumplió'); }
    catch (e) { toastError(`El abono quedó anotado, pero el plan no se pudo borrar: ${mensaje(e)}`); }
    listo();
  };

  const conCuentas = vista !== 'libros';
  const trabajo = ventana?.que === 'abonar' ? carga?.trabajos.find(t => t.id === ventana.mov.cotizacion_id) : undefined;
  return (
    <div className="anim-in">
      <PageHeader title="Finanzas" subtitle={SUBTITULO[vista]} actions={(!conCuentas || carga) && <>
        <button className="btn btn-ghost" onClick={exportar} disabled={bajando}><Download size={14} /> Excel para el contador</button>
        {conCuentas && <button className="btn btn-ghost" onClick={() => setVentana({ que: 'planificar' })}><CalendarPlus size={14} /> Planificar</button>}
        {conCuentas && <button className="btn btn-primary" onClick={() => setVentana({ que: 'nuevo' })}><HandCoins size={14} /> Registrar pago</button>}
      </>} />
      {vistas.length > 1 && <Pestanas etiqueta="Finanzas" opciones={vistas} valor={vista} onCambio={setPedida} />}
      {conCuentas && fase === false ? <FaltaSQL archivo="supabase_fase41_finanzas.sql" /> : <>
        <div className={s.barraMes}>
          {vista === 'ano' ? <>
            <button className="btn btn-ghost btn-sm" onClick={() => setElegido(`${Number(ano) - 1}-12`)} aria-label="Año anterior" disabled={!desde || ano <= desde.slice(0, 4)}><ChevronLeft size={15} /></button>
            <b>{ano}</b>
            <button className="btn btn-ghost btn-sm" onClick={() => setElegido(`${Number(ano) + 1}-01`)} aria-label="Año siguiente" disabled={ano >= actual.slice(0, 4)}><ChevronRight size={15} /></button>
          </> : <>
            <button className="btn btn-ghost btn-sm" onClick={() => setElegido(moverMes(mes, -1))} aria-label="Mes anterior" disabled={conCuentas && !!desde && mes <= desde}><ChevronLeft size={15} /></button>
            <input className="input" type="month" value={mes} min={conCuentas ? desde : undefined} max={conCuentas ? moverMes(actual, 12) : actual} onChange={e => e.target.value && setElegido(e.target.value)} aria-label="Mes" />
            <button className="btn btn-ghost btn-sm" onClick={() => setElegido(moverMes(mes, 1))} aria-label="Mes siguiente" disabled={mes >= (conCuentas ? moverMes(actual, 12) : actual)}><ChevronRight size={15} /></button>
            <b>{nombreMes(mes)}</b>{conCuentas && mes > actual && <span className={s.nota}>Proyección con lo que ya se sabe</span>}
          </>}
        </div>
        {vista === 'libros' ? <Libros mes={mes} verCompras={verCompras} conF29={!verMes || fase === false} />
          : fallo && !carga ? <NoCargo titulo="No se pudieron cargar las finanzas" onReintentar={cargar} />
          : !carga || !delMes ? <div className="skeleton" style={{ height: 420 }} />
          : vista === 'ano' ? delAno.length > 0 && <Ano meses={delAno} ano={ano} onMes={m => { setElegido(m); setPedida('mes'); }} />
          : <Mes m={delMes} carga={carga} puede={puede} onAccion={alActuar} />}
      </>}

      {carga && ventana && (
        ventana.que === 'ajustes' ? <AjustesFinanzas carga={carga} onCerrar={() => setVentana(null)} onListo={listo} />
          : ventana.que === 'planificar' || (ventana.que === 'corregir' && ventana.mov.estado === 'previsto')
            ? <Planificar carga={carga} mes={mes} mov={'mov' in ventana ? ventana.mov : undefined} onCerrar={() => setVentana(null)} onListo={listo} />
          : ventana.que === 'abonar'
            ? <RegistrarAbono cotId={ventana.mov.cotizacion_id!} folio={trabajo?.folio || ventana.mov.concepto || ''} saldo={trabajo?.saldo || 0} atrasado={trabajo?.atrasado || 0} ivaRatio={trabajo?.ivaRatio}
                ppmPct={carga.datos.ajustes.ppmPct} montoInicial={ventana.mov.monto} onCerrar={() => setVentana(null)} onListo={() => llego(ventana.mov)} />
          : <RegistrarPago datos={carga.datos} meses={meses} mes={mes > actual ? actual : mes} mov={'mov' in ventana ? ventana.mov : undefined} inicial={ventana.que === 'pagar' ? ventana.pago : undefined}
              onCerrar={() => setVentana(null)} onListo={listo} />
      )}
    </div>
  );
}

export default function FinanzasPage() {
  return <Suspense fallback={<div className="skeleton" style={{ height: 420 }} />}><Contenido /></Suspense>;
}
