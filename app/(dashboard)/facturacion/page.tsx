'use client';

/**
 * Finanzas → Cobranza (fase 25). Cada trabajo aprobado es una cuenta: total, abonos libres y saldo.
 * Con la facturación activa (Configuración → Datos de la empresa):
 * - fase 36: «Por facturar» (lo cobrado sin factura, para facturarlo en su mes) y «Documentos» (las
 *   facturas, boletas y notas de crédito emitidas). ?vista=por_facturar o documentos abre esa pestaña.
 * - sin la fase 36: «Facturas» (los cobros del plan con OC, HES y factura).
 * Sin la fase 25, la página de siempre (Por facturar y cobranza).
 */

import { useCallback, useEffect, useState } from 'react';
import NoCargo from '@/components/NoCargo';
import PageHeader from '@/components/PageHeader';
import { Pestanas } from '@/components/Piezas';
import Cobranza from '@/components/cobranza/Cobranza';
import Documentos from '@/components/facturacion/Documentos';
import Facturas from '@/components/facturacion/Facturas';
import PorFacturar from '@/components/facturacion/PorFacturar';
import { faseAplicada } from '@/lib/fases';
import { cobranzaService, type AjustesCobranza } from '@/services/cobranza';

type Vista = 'cobranza' | 'facturas' | 'por_facturar' | 'documentos';
const VISTAS: Vista[] = ['por_facturar', 'documentos'];

export default function FacturacionPage() {
  const [fases, setFases] = useState<{ f25: boolean; f36: boolean } | null>(null);
  const [aj, setAj] = useState<AjustesCobranza | null>(null);
  const [vista, setVista] = useState<Vista>('cobranza');
  const [fallo, setFallo] = useState(false);
  const cargar = useCallback(() => {
    setFallo(false);
    Promise.all([faseAplicada(25), faseAplicada(36), cobranzaService.ajustes()])
      .then(([f25, f36, a]) => { setFases({ f25, f36 }); setAj(a); }, () => setFallo(true));
  }, []);
  useEffect(() => {
    cargar();
    const v = new URLSearchParams(window.location.search).get('vista') as Vista | null;
    if (v && VISTAS.includes(v)) setVista(v);
  }, [cargar]);

  if (fallo) return <div className="anim-in"><PageHeader title="Cobranza" /><NoCargo onReintentar={cargar} /></div>;
  if (!fases || (fases.f25 && !aj)) return <div className="skeleton" style={{ height: 260 }} />;
  if (!fases.f25) {
    return (
      <div className="anim-in">
        <PageHeader title="Por facturar y cobranza"
          subtitle="Cada cobro de un trabajo (anticipo, saldo) y cada OT cerrada llega aquí solo. Anota el pago apenas llegue (queda pagado aunque falte la factura) y avanza la factura por sus etapas." />
        <Facturas />
      </div>
    );
  }
  const conFacturas = !!aj?.facturacionActiva;
  const porAbono = conFacturas && fases.f36;
  const opciones: { clave: Vista; texto: string }[] = porAbono
    ? [{ clave: 'cobranza', texto: 'Cuentas' }, { clave: 'por_facturar', texto: 'Por facturar' }, { clave: 'documentos', texto: 'Documentos' }]
    : [{ clave: 'cobranza', texto: 'Cuentas' }, { clave: 'facturas', texto: 'Facturas' }];
  const ver = opciones.some(o => o.clave === vista) ? vista : 'cobranza';
  return (
    <div className="anim-in">
      <PageHeader title={porAbono ? 'Cobranza y facturación' : 'Cobranza'}
        subtitle={porAbono
          ? 'Anota cada abono apenas llegue y factúralo en el mismo mes: el saldo, lo atrasado y lo que falta facturar se calculan solos.'
          : 'Lo que te deben de cada trabajo. Anota cada abono apenas llegue, del monto que sea: el saldo y lo atrasado según el plan de cobro se calculan solos.'} />
      {conFacturas && <Pestanas etiqueta="Cobranza y facturación" valor={ver} onCambio={setVista} opciones={opciones} />}
      {ver === 'por_facturar' ? <PorFacturar />
        : ver === 'documentos' ? <Documentos />
        : ver === 'facturas' ? <Facturas conAbonos />
        : <Cobranza />}
    </div>
  );
}
