'use client';

import { useState, useEffect } from 'react';
import { Settings, Save, Loader2, Building2, Percent, Hash, Landmark } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/hooks/useToast';
import { avisoRut } from '@/lib/rut';
import type { EmpresaInfo } from '@/types';
import { empresaService, datosDe, emisoraPrincipal, type DatosEmisora } from '@/services/empresa';
import IAEstadoCard from '@/components/IAEstadoCard';
import AvisosCelularAdmin from '@/components/AvisosCelularAdmin';
import AdminSistema from '@/components/AdminSistema';
import Link from 'next/link';
import PageHeader from '@/components/PageHeader';
import EmpresaFormal from '@/components/configuracion/EmpresaFormal';

/** Lo que queda en configuracion_empresa. Los datos de la empresa viven en `empresas` (la emisora). */
interface Config {
  iva_porcentaje: number;
  moneda: string;
  proximo_folio: number;
  condiciones_default: string;
  garantia_default: string;
}

const DEFAULTS: Config = {
  iva_porcentaje: 19,
  moneda: 'CLP',
  proximo_folio: 1,
  condiciones_default: '• Validez de la oferta: 15 días corridos.\n• Forma de Pago: 50% anticipo al inicio y 50% al finalizar.\n• Medios de pago: Transferencia electrónica o efectivo.',
  garantia_default: '• Garantía: 6 meses sobre la mano de obra instalada.\n• La garantía no cubre fallas por mal uso o intervención de terceros.',
};

const CAMPOS_EMPRESA: { label: string; key: keyof DatosEmisora; placeholder: string }[] = [
  { label: 'Razón social', key: 'nombre', placeholder: 'Como dice el estatuto' },
  { label: 'RUT', key: 'rut', placeholder: '12.345.678-5' },
  { label: 'Giro', key: 'giro', placeholder: 'Como lo registraste en el SII' },
  { label: 'Dirección', key: 'direccion', placeholder: 'Calle 123, comuna' },
  { label: 'Teléfono', key: 'telefono', placeholder: '+56 9 XXXX XXXX' },
  { label: 'Email', key: 'email', placeholder: 'contacto@empresa.cl' },
  { label: 'Sitio web', key: 'website', placeholder: 'www.empresa.cl' },
];

const CAMPOS_BANCO: { label: string; key: keyof DatosEmisora; placeholder: string }[] = [
  { label: 'Banco', key: 'banco', placeholder: 'Banco de la cuenta de la empresa' },
  { label: 'Tipo de cuenta', key: 'tipo_cuenta', placeholder: 'Cuenta corriente' },
  { label: 'N° de cuenta', key: 'cuenta_bancaria', placeholder: '0000000000' },
];

export default function ConfiguracionPage() {
  const { success, error: toastError } = useToast();
  const [config, setConfig] = useState<Config>(DEFAULTS);
  const [emisoras, setEmisoras] = useState<EmpresaInfo[]>([]);
  const [empId, setEmpId] = useState<string | null>(null);
  const [emp, setEmp] = useState<DatosEmisora>(datosDe(null));
  // Sube al guardar, para que «Pasar a empresa formal» vuelva a leer los datos.
  const [vuelta, setVuelta] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadConfig();
  }, []);

  async function loadConfig() {
    setLoading(true);
    const [{ data }, lista] = await Promise.all([
      supabase.from('configuracion_empresa').select('*').limit(1).maybeSingle(),
      empresaService.emisoras().catch(() => [] as EmpresaInfo[]),
    ]);
    if (data) {
      setConfig({
        iva_porcentaje: data.iva_porcentaje ?? 19,
        moneda: data.moneda || 'CLP',
        proximo_folio: data.proximo_folio ?? 1,
        condiciones_default: data.condiciones_default || DEFAULTS.condiciones_default,
        garantia_default: data.garantia_default || DEFAULTS.garantia_default,
      });
    }
    const principal = emisoraPrincipal(lista);
    setEmisoras(lista);
    setEmpId(principal?.id || null);
    setEmp(datosDe(principal));
    setLoading(false);
  }

  const set = (k: keyof Config) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const val = e.target.type === 'number' ? parseFloat(e.target.value) || 0 : e.target.value;
    setConfig(p => ({ ...p, [k]: val }));
  };
  const setE = (k: keyof DatosEmisora) => (e: React.ChangeEvent<HTMLInputElement>) => setEmp(p => ({ ...p, [k]: e.target.value }));
  const elegirEmisora = (id: string) => {
    setEmpId(id);
    setEmp(datosDe(emisoras.find(x => x.id === id) || null));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const guardada = await empresaService.guardar(empId, emp);
      setEmisoras(l => (l.some(x => x.id === guardada.id) ? l.map(x => (x.id === guardada.id ? guardada : x)) : [...l, guardada]));
      setEmpId(guardada.id || null);
      setEmp(datosDe(guardada));
      // configuracion_empresa guarda una copia de los datos de la empresa (la de antes de la fase 20).
      const fila = {
        ...config,
        nombre: guardada.nombre, rut: guardada.rut, giro: guardada.giro || '', direccion: guardada.direccion || '',
        telefono: guardada.telefono || '', email: guardada.email || '', web: guardada.website || '',
      };
      const { data: existing } = await supabase.from('configuracion_empresa').select('id').limit(1).maybeSingle();
      const { error } = existing
        ? await supabase.from('configuracion_empresa').update({ ...fila, updated_at: new Date().toISOString() }).eq('id', existing.id)
        : await supabase.from('configuracion_empresa').insert([fila]);
      if (error) throw new Error(error.message);
      setVuelta(v => v + 1);
      success('Configuración guardada correctamente');
    } catch (e: unknown) {
      toastError('Error al guardar: ' + (e instanceof Error ? e.message : 'Error'));
    } finally {
      setSaving(false);
    }
  };

  const sectionLabel: React.CSSProperties = {
    fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.76rem', color: 'var(--y)',
    display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem',
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '40vh' }}>
        <Loader2 size={24} color="var(--y)" className="iv-spin" />
      </div>
    );
  }

  return (
    <div className="anim-in">
      <PageHeader
        eyebrow="Preferencias del sistema"
        title="Configuración"
        subtitle="Empresa, textos por defecto, plantillas e inteligencia artificial"
        actions={<>
          <button onClick={handleSave} disabled={saving} className="btn btn-primary">
            {saving ? <Loader2 size={13} className="iv-spin" /> : <Save size={13} />}
            Guardar cambios
          </button>
        </>}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '2px' }}>

        {/* Datos empresa */}
        <div id="empresa" style={{ background: 'var(--bg2)', border: '1px solid var(--border2)', borderTop: '2px solid var(--y-brand)', padding: '1.5rem' }}>
          <p style={sectionLabel}><Building2 size={13} /> Datos de la empresa</p>
          <p style={{ fontSize: '0.76rem', color: 'var(--muted)', margin: '-0.5rem 0 1rem' }}>
            Salen en las cotizaciones, las facturas, la cobranza y los informes.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
            {emisoras.length > 1 && (
              <div>
                <label className="label-muted" style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.7rem' }}>Empresa emisora</label>
                <select className="input input-sm" value={empId || ''} onChange={e => elegirEmisora(e.target.value)}>
                  {emisoras.map(x => <option key={x.id} value={x.id}>{x.nombre}{x.rut ? ` · ${x.rut}` : ''}</option>)}
                </select>
              </div>
            )}
            {CAMPOS_EMPRESA.map(({ label, key, placeholder }) => (
              <div key={key}>
                <label className="label-muted" style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.7rem' }}>{label}</label>
                <input className="input input-sm" value={emp[key] || ''} onChange={setE(key)} placeholder={placeholder} />
                {key === 'rut' && avisoRut(emp.rut) && (
                  <p style={{ fontSize: '0.72rem', color: 'var(--danger, #e5484d)', marginTop: '0.3rem' }}>{avisoRut(emp.rut)}</p>
                )}
              </div>
            ))}
          </div>
          <p style={{ ...sectionLabel, marginTop: '1.5rem' }}><Landmark size={13} /> Datos para transferencias</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
            {CAMPOS_BANCO.map(({ label, key, placeholder }) => (
              <div key={key}>
                <label className="label-muted" style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.7rem' }}>{label}</label>
                <input className="input input-sm" value={emp[key] || ''} onChange={setE(key)} placeholder={placeholder}
                  list={key === 'tipo_cuenta' ? 'tipos-cuenta' : undefined} />
              </div>
            ))}
            <datalist id="tipos-cuenta">
              <option value="Cuenta corriente" /><option value="Cuenta vista" /><option value="Cuenta RUT" /><option value="Cuenta de ahorro" />
            </datalist>
            <p style={{ fontSize: '0.72rem', color: 'var(--muted)', margin: 0 }}>
              En la cotización salen con la razón social y el RUT de arriba como titular: usa la cuenta a nombre de la empresa.
            </p>
          </div>
        </div>

        {/* Config fiscal */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <div style={{ background: 'var(--bg2)', border: '1px solid var(--border2)', borderTop: '2px solid var(--y-brand)', padding: '1.5rem' }}>
            <p style={sectionLabel}><Percent size={13} /> Configuración fiscal</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
              <div>
                <label className="label-muted" style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.7rem' }}>IVA (%)</label>
                <input type="number" min="0" max="99" step="1" className="input input-sm" value={config.iva_porcentaje} onChange={set('iva_porcentaje')} />
              </div>
              <div>
                <label className="label-muted" style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.7rem' }}>Moneda</label>
                <select className="input input-sm" value={config.moneda} onChange={set('moneda')}>
                  <option value="CLP">CLP — Peso Chileno</option>
                  <option value="USD">USD — Dólar</option>
                  <option value="EUR">EUR — Euro</option>
                  <option value="UF">UF — Unidad de Fomento</option>
                </select>
              </div>
            </div>
          </div>

          <div style={{ background: 'var(--bg2)', border: '1px solid var(--border2)', padding: '1.5rem' }}>
            <p style={sectionLabel}><Hash size={13} /> Numeración de folios</p>
            <div>
              <label className="label-muted" style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.7rem' }}>Próximo folio</label>
              <input type="number" min="1" step="1" className="input input-sm" value={config.proximo_folio} onChange={set('proximo_folio')} />
              <p style={{ fontSize: '0.72rem', color: 'var(--muted)', marginTop: '0.4rem' }}>
                La siguiente cotización será <strong style={{ color: 'var(--y)' }}>IV-{String(config.proximo_folio).padStart(4, '0')}</strong>
              </p>
            </div>
          </div>
        </div>

        {/* Textos por defecto */}
        <div style={{ background: 'var(--bg2)', border: '1px solid var(--border2)', padding: '1.5rem', gridColumn: '1 / -1' }}>
          <p style={sectionLabel}><Settings size={13} /> Textos por defecto</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '1rem' }}>
            <div>
              <label className="label-muted" style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.7rem' }}>Condiciones comerciales por defecto</label>
              <textarea className="input" value={config.condiciones_default} onChange={set('condiciones_default')} rows={5} style={{ resize: 'vertical', fontSize: '0.82rem', lineHeight: 1.6 }} />
            </div>
            <div>
              <label className="label-muted" style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.7rem' }}>Garantía por defecto</label>
              <textarea className="input" value={config.garantia_default} onChange={set('garantia_default')} rows={5} style={{ resize: 'vertical', fontSize: '0.82rem', lineHeight: 1.6 }} />
            </div>
          </div>
        </div>

        {/* Plantillas y ajustes de cotización: ahora viven en Comercial (cotizador TecApp). */}
        <div className="panel-y" style={{ padding: '1rem 1.25rem', display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ flex: 1, minWidth: 220, fontSize: '0.86rem', color: 'var(--text)' }}>
            Las plantillas de cotización (textos, presentación) y los ajustes (validez, mensajes, próximo N°) se manejan desde Cotizaciones.
          </span>
          <Link href="/cotizador/plantillas" className="btn btn-ghost btn-sm">Plantillas</Link>
          <Link href="/cotizador/ajustes" className="btn btn-ghost btn-sm">Ajustes de cotización</Link>
        </div>

        {/* Avisos al celular (push): configurarlos y revisar que lleguen */}
        <AvisosCelularAdmin />

        {/* Fase 28: lo que falta para facturar con IVA (no cambia nada solo) */}
        <EmpresaFormal key={vuelta} />

        {/* Respaldo en Excel y errores recientes de la app */}
        <AdminSistema />

        {/* Inteligencia artificial: proveedores y prueba */}
        <IAEstadoCard />
      </div>
    </div>
  );
}
