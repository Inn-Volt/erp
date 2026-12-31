'use client';

/**
 * Configuración → Datos de la empresa: la única emisora (fase 33). De aquí salen los datos de las
 * cotizaciones, los informes, la cobranza y las facturas. La validez, las garantías, la forma de pago
 * y la numeración se manejan en Ajustes de cotización.
 */

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/hooks/useToast';
import { avisoRut } from '@/lib/rut';
import type { EmpresaInfo } from '@/types';
import { empresaService, datosDe, emisoraPrincipal, type DatosEmisora } from '@/services/empresa';
import NoCargo from '@/components/NoCargo';
import PageHeader from '@/components/PageHeader';
import { Bloque } from '@/components/Piezas';
import EmpresaFormal from '@/components/configuracion/EmpresaFormal';
import { ConfigDTE } from '@/components/facturacion/FacturaElectronica';
import { useFase } from '@/lib/fases';

type Campo = { label: string; key: keyof DatosEmisora; placeholder: string };
const CAMPOS_EMPRESA: Campo[] = [
  { label: 'Razón social', key: 'nombre', placeholder: 'Como dice el estatuto' },
  { label: 'RUT', key: 'rut', placeholder: '12.345.678-5' },
  { label: 'Giro', key: 'giro', placeholder: 'Como lo registraste en el SII' },
  { label: 'Dirección', key: 'direccion', placeholder: 'Calle 123, comuna' },
  { label: 'Teléfono', key: 'telefono', placeholder: '+56 9 XXXX XXXX' },
  { label: 'Correo', key: 'email', placeholder: 'contacto@empresa.cl' },
  { label: 'Sitio web', key: 'website', placeholder: 'www.empresa.cl' },
];
const CAMPOS_BANCO: Campo[] = [
  { label: 'Banco', key: 'banco', placeholder: 'Banco de la cuenta de la empresa' },
  { label: 'Tipo de cuenta', key: 'tipo_cuenta', placeholder: 'Cuenta corriente' },
  { label: 'N° de cuenta', key: 'cuenta_bancaria', placeholder: '0000000000' },
];

export default function EmpresaPage() {
  const { success, error: toastError } = useToast();
  const fase15 = useFase(15);
  const [emisoras, setEmisoras] = useState<EmpresaInfo[] | null>(null);
  const [empId, setEmpId] = useState<string | null>(null);
  const [emp, setEmp] = useState<DatosEmisora>(datosDe(null));
  // Sube al guardar, para que «Pasar a empresa formal» vuelva a leer los datos.
  const [vuelta, setVuelta] = useState(0);
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState(false);

  // Si no se pudo leer, no se muestra el formulario vacío: guardarlo crearía otra empresa.
  const cargar = useCallback(() => {
    setFallo(false);
    empresaService.emisoras().then(lista => {
      const principal = emisoraPrincipal(lista);
      setEmisoras(lista);
      setEmpId(principal?.id || null);
      setEmp(datosDe(principal));
    }).catch(() => setFallo(true));
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const guardar = async () => {
    setGuardando(true);
    try {
      const g = await empresaService.guardar(empId, emp);
      setEmisoras(l => ((l || []).some(x => x.id === g.id) ? l!.map(x => (x.id === g.id ? g : x)) : [...(l || []), g]));
      setEmpId(g.id || null);
      setEmp(datosDe(g));
      // configuracion_empresa guarda una copia de los datos de la empresa (la de antes de la fase 20).
      const fila = { nombre: g.nombre, rut: g.rut, giro: g.giro || '', direccion: g.direccion || '', telefono: g.telefono || '', email: g.email || '', web: g.website || '' };
      const { data: existe, error: sinLeer } = await supabase.from('configuracion_empresa').select('id').limit(1).maybeSingle();
      if (sinLeer) throw new Error(sinLeer.message);
      const { error } = existe
        ? await supabase.from('configuracion_empresa').update({ ...fila, updated_at: new Date().toISOString() }).eq('id', existe.id)
        : await supabase.from('configuracion_empresa').insert([fila]);
      if (error) throw new Error(error.message);
      setVuelta(v => v + 1);
      success('Datos de la empresa guardados');
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudieron guardar los datos');
    } finally { setGuardando(false); }
  };

  const campos = (lista: Campo[]) => (
    <div className="grid gap-3 sm:grid-cols-2">
      {lista.map(({ label, key, placeholder }) => (
        <label key={key} className="flex flex-col gap-1 text-[13px] font-medium text-content-muted">
          {label}
          <input className="input" value={emp[key] || ''} placeholder={placeholder} list={key === 'tipo_cuenta' ? 'tipos-cuenta' : undefined}
            onChange={e => setEmp(p => ({ ...p, [key]: e.target.value }))} />
          {key === 'rut' && avisoRut(emp.rut) && <span className="text-xs" style={{ color: 'var(--danger)' }}>{avisoRut(emp.rut)}</span>}
        </label>
      ))}
    </div>
  );

  return (
    <div className="anim-in">
      <PageHeader title="Datos de la empresa" subtitle="Salen en las cotizaciones, los informes, la cobranza y las facturas."
        actions={<button onClick={guardar} disabled={guardando || !emisoras} className="btn btn-primary">
          {guardando ? <Loader2 size={15} className="iv-spin" /> : <Save size={15} />} Guardar
        </button>} />
      {fallo ? <NoCargo titulo="No se pudieron cargar los datos de la empresa" onReintentar={cargar} /> : !emisoras ? <div className="skeleton" style={{ height: 320 }} /> : (
        <div className="flex flex-col gap-3">
          {emisoras.length > 1 && (
            <p className="rounded-xl border border-line bg-surface p-3 text-[13px]" style={{ color: 'var(--warning)' }}>
              Hay {emisoras.length} empresas emisoras en la base. Corre el SQL de la fase 33 (supabase_fase33_empresa_unica.sql)
              para dejar una sola, con los datos de INNVOLT SpA.
            </p>
          )}
          <div className="grid items-start gap-3 lg:grid-cols-2">
            <div id="empresa"><Bloque relleno titulo="Identificación y contacto">{campos(CAMPOS_EMPRESA)}</Bloque></div>
            <Bloque relleno titulo="Cuenta para transferencias">
              {campos(CAMPOS_BANCO)}
              <datalist id="tipos-cuenta">
                <option value="Cuenta corriente" /><option value="Cuenta vista" /><option value="Cuenta RUT" /><option value="Cuenta de ahorro" />
              </datalist>
              <p className="mt-3 text-[13px] text-content-muted">
                En la cotización sale con la razón social y el RUT de la empresa como titular: usa la cuenta a nombre de la empresa.
              </p>
            </Bloque>
          </div>
          <EmpresaFormal key={vuelta} />
          {fase15 && <ConfigDTE />}
        </div>
      )}
    </div>
  );
}
