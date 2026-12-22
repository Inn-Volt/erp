'use client';

/**
 * Finanzas → Mano de obra y costos (fase 38): una sola pantalla para lo que cuesta la empresa.
 *   · Sueldos y costos: las personas (sueldo real y presupuestado, honorarios y externos), los gastos
 *     fijos y los de terreno; de ahí salen lo que vale la hora de cada uno, el costo base y lo mínimo
 *     que hay que facturar. Las cotizaciones usan estos valores.
 *   · Calculadora HH: las tarifas por cargo y el precio de un trabajo según quién lo hace.
 * Cada parte se muestra según los permisos; `?ver=hh` abre la calculadora.
 */

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import PageHeader from '@/components/PageHeader';
import { Pestanas } from '@/components/Piezas';
import CalculoHH from '@/components/hh/CalculoHH';
import CostosEmpresa from '@/components/manoObra/CostosEmpresa';
import { usePermisos } from '@/hooks/usePermisos';

type Vista = 'costos' | 'hh';

function Contenido() {
  const pedida = useSearchParams().get('ver');
  const { puedeAlguno } = usePermisos();
  const vistas: { clave: Vista; texto: string }[] = [
    ...(puedeAlguno(['gastos.aprobar', 'configuracion.gestionar', 'cotizaciones.aprobar']) ? [{ clave: 'costos' as const, texto: 'Sueldos y costos' }] : []),
    ...(puedeAlguno(['hh.ver', 'hh.configurar']) ? [{ clave: 'hh' as const, texto: 'Calculadora HH' }] : []),
  ];
  const [elegida, setElegida] = useState<Vista>(pedida === 'hh' ? 'hh' : 'costos');
  const vista = vistas.some(v => v.clave === elegida) ? elegida : vistas[0]?.clave;

  return (
    <div className="anim-in">
      <PageHeader title="Mano de obra y costos" subtitle={vista === 'hh'
        ? 'Cuánto cobrar por un trabajo según quién lo hace y cuánto toma. Valores netos: el IVA va al final.'
        : 'Lo que cuesta la empresa cada mes, lo que vale la hora de cada uno y lo mínimo que hay que facturar.'} />
      {vistas.length > 1 && <Pestanas etiqueta="Mano de obra y costos" opciones={vistas} valor={vista} onCambio={setElegida} />}
      {/* Las dos quedan montadas: al ir y volver no se pierde lo que se está escribiendo. */}
      {vistas.map(v => <div key={v.clave} hidden={vista !== v.clave}>{v.clave === 'hh' ? <CalculoHH /> : <CostosEmpresa />}</div>)}
    </div>
  );
}

export default function ManoDeObraPage() {
  return <Suspense fallback={<div className="skeleton" style={{ height: 320 }} />}><Contenido /></Suspense>;
}
