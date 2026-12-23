'use client';

/**
 * Propuesta de visita técnica para el CLIENTE (/v/<token>).
 * Sin login: el token del enlace es la llave. La lee, baja el PDF y la acepta: escribe sus datos, dónde
 * es la visita y qué necesita, y la firma con el dedo. Con eso InnVolt recibe la solicitud y la agenda.
 * El PDF que baja después lleva sus datos y su firma.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Clock, FileText, Loader2 } from 'lucide-react';
import FirmaPad from '@/components/FirmaPad';
import TextoFormato from '@/components/TextoFormato';
import { Aviso, BarraFija, BotonAceptar, btnSec, C, Contacto, Espera, Estado, Hoja, input, Tarjeta, TarjetaPlegable } from '@/components/publico/Piezas';
import { formatMonto } from '@/lib/cotizador/calculo';
import { textoImportante } from '@/lib/empresa';
import { equivalenteVisita, faltaParaAceptar, lineasDe, montosVisita, totalVisita, type DatosAceptacion, type ValorVisita } from '@/lib/propuestaVisita';
import type { PropuestaPublica } from '@/types/publico';
import { formatDate, nombreArchivo } from '@/utils';

const VACIO: DatosAceptacion = { nombre: '', rut: '', telefono: '', correo: '', direccion: '', necesita: '', horario: '', valor_id: '', firma: '' };
const TEXTO = { fontSize: 14, lineHeight: 1.6, color: '#333' };

const Lista = ({ texto }: { texto: string }) => (
  <ul style={{ ...TEXTO, margin: 0, paddingLeft: 18, listStyle: 'disc' }}>{lineasDe(texto).map((x, i) => <li key={i} style={{ marginBottom: 3 }}>{x}</li>)}</ul>
);

export default function PropuestaClientePage() {
  const { token } = useParams<{ token: string }>();
  const [d, setD] = useState<PropuestaPublica | null>(null);
  const [error, setError] = useState('');
  const [modo, setModo] = useState<'ver' | 'aceptar' | 'listo'>('ver');
  const [f, setF] = useState(VACIO);
  const [conforme, setConforme] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [genPDF, setGenPDF] = useState(false);
  const [verMas, setVerMas] = useState(false);
  const [aviso, setAviso] = useState('');
  const formulario = useRef<HTMLDivElement>(null);

  const cargar = useCallback(async () => {
    try {
      const interno = new URLSearchParams(window.location.search).get('interno') === '1';
      const res = await fetch(`/api/publico/visita/${token}${interno ? '?interno=1' : ''}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) { setError(data?.error || 'No se pudo cargar la propuesta.'); return; }
      const { propuesta: { valores } } = data as PropuestaPublica;
      setD(data);
      if (valores.length === 1) setF(x => ({ ...x, valor_id: valores[0].id }));
    } catch { setError('Error de conexión. Revisa tu internet e intenta de nuevo.'); }
  }, [token]);
  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => { if (modo !== 'ver') window.scrollTo({ top: modo === 'aceptar' ? (formulario.current?.offsetTop || 0) - 12 : 0, behavior: 'smooth' }); }, [modo]);

  if (error || !d) return <Espera error={error} />;
  const { propuesta: p, empresa, aceptacion } = d;
  const porAceptar = d.estado === 'Enviada' && d.vigente;
  const valores = aceptacion ? p.valores.filter(v => v.id === aceptacion.valor_id) : p.valores;
  const elegido = p.valores.find(v => v.id === f.valor_id);
  const fmt = (v: number) => formatMonto(v, p.moneda);
  const poner = (x: Partial<DatosAceptacion>) => setF(a => ({ ...a, ...x }));

  const descargarPDF = async () => {
    setGenPDF(true);
    try {
      const [{ pdf }, { default: PropuestaVisitaPDF }, { saveAs }] = await Promise.all([
        import('@react-pdf/renderer'), import('@/components/pdf/PropuestaVisitaPDF'), import('file-saver'),
      ]);
      const blob = await pdf(<PropuestaVisitaPDF {...d} enlace={window.location.href.split('?')[0]} />).toBlob();
      saveAs(blob, `Propuesta_visita_tecnica_${nombreArchivo(empresa.nombre)}${aceptacion ? '_firmada' : ''}.pdf`);
    } catch { setAviso('No se pudo generar el PDF. Intenta nuevamente.'); }
    finally { setGenPDF(false); }
  };

  const aceptar = async () => {
    const falta = faltaParaAceptar(f, p.valores) || (conforme ? null : 'Marca que aceptas la propuesta.');
    if (falta) { setAviso(falta); return; }
    setEnviando(true); setAviso('');
    try {
      const res = await fetch(`/api/publico/visita/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
      const data = await res.json();
      if (!res.ok) { setAviso(data?.error || 'No se pudo registrar tu firma.'); return; }
      await cargar();
      setModo('listo');
    } catch { setAviso('No hay conexión. Revisa tu internet e intenta nuevamente.'); }
    finally { setEnviando(false); }
  };

  const campo = (k: 'nombre' | 'rut' | 'telefono' | 'correo' | 'direccion' | 'horario', rotulo: string, x: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{rotulo}
      <input {...x} style={{ ...input, marginTop: 5, fontWeight: 400 }} value={f[k]} onChange={e => poner({ [k]: e.target.value })} />
    </label>
  );
  const Valor = ({ v }: { v: ValorVisita }) => {
    const m = montosVisita(v.neto || 0, p.moneda);
    return (
      <div>
        <p style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.15, margin: '4px 0 0' }}>{totalVisita(v, p.moneda)}</p>
        {m.total > 0 && <p style={{ fontSize: 13, color: '#cfcfcf', margin: '4px 0 0' }}>Neto {fmt(m.neto)} + IVA {fmt(m.iva)}</p>}
        {equivalenteVisita(v, p.moneda, d.uf) && <p style={{ fontSize: 13, color: '#cfcfcf', margin: '2px 0 0' }}>{equivalenteVisita(v, p.moneda, d.uf)}</p>}
        <p style={{ fontSize: 14, fontWeight: 700, margin: '10px 0 0' }}>{v.nombre}</p>
        {v.detalle && <p style={{ fontSize: 13, color: '#cfcfcf', margin: '2px 0 0' }}>{v.detalle}</p>}
      </div>
    );
  };
  const banco: [string, string | undefined][] = [['Titular', empresa.nombre], ['RUT', empresa.rut], ['Banco', empresa.banco], ['Tipo', empresa.tipo_cuenta], ['N° de cuenta', empresa.cuenta_bancaria], ['Correo', empresa.email]];
  const pideTransferencia = !!aceptacion && !!valores[0]?.neto && !!empresa.cuenta_bancaria && d.diseno.mostrar_banco !== false;

  return (
    <Hoja empresa={empresa} titulo="Propuesta de visita técnica" detalle={`Emitida ${formatDate(d.fecha)}`} conBarra={porAceptar && modo === 'ver'}
      fuera={<>
        {porAceptar && modo === 'ver' && (
          <BarraFija>
            <button type="button" style={{ ...btnSec, flex: '0 0 auto', padding: '0 14px' }} onClick={descargarPDF} disabled={genPDF} aria-label="Descargar PDF" title="Descargar PDF">
              {genPDF ? <Loader2 size={18} className="iv-spin" /> : <FileText size={18} />}</button>
            <BotonAceptar onClick={() => setModo('aceptar')}>Aceptar y firmar</BotonAceptar>
          </BarraFija>
        )}
        <Aviso texto={aviso} onCerrar={() => setAviso('')} />
      </>}>
      {aceptacion ? (
        <Estado tono="ok" icono={<CheckCircle2 size={22} />}>
          <strong>{modo === 'listo' ? '¡Gracias! Recibimos tu aceptación.' : `Aceptada y firmada por ${aceptacion.nombre} el ${formatDate(aceptacion.fecha)}.`}</strong>
          {modo === 'listo' && ' Te contactaremos para coordinar el día y la hora. Puedes descargar el PDF firmado más abajo.'}
        </Estado>
      ) : d.estado === 'Anulada' ? <Estado tono="gris">Esta propuesta ya no está disponible. Escríbenos y te enviamos otra.</Estado>
        : !d.vigente ? <Estado tono="mal" icono={<AlertTriangle size={18} />}>Esta propuesta venció el {formatDate(d.vence)}. Escríbenos y te enviamos otra.</Estado>
        : d.vence && <Estado tono="aviso" icono={<Clock size={16} />}>Propuesta válida hasta el <strong>{formatDate(d.vence)}</strong></Estado>}

      {pideTransferencia && (
        <Tarjeta titulo="Datos para transferencia">
          {p.forma_pago && <p style={{ ...TEXTO, margin: '0 0 8px' }}>{p.forma_pago}</p>}
          {banco.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} style={{ display: 'flex', gap: 12, fontSize: 14, padding: '3px 0' }}><span style={{ width: 100, flexShrink: 0, color: C.muted }}>{k}</span><strong style={{ overflowWrap: 'anywhere' }}>{v}</strong></div>
          ))}
        </Tarjeta>
      )}

      <section style={{ background: C.dark, color: '#fff', borderRadius: 14, padding: '20px 20px', marginBottom: 12 }}>
        <p style={{ fontSize: 12, fontWeight: 800, letterSpacing: 2.2, color: C.spark, margin: 0 }}>VALOR DE LA VISITA</p>
        {valores.map((v, i) => <div key={v.id} style={i ? { borderTop: '1px solid #3d3a31', marginTop: 16, paddingTop: 12 } : undefined}><Valor v={v} /></div>)}
      </section>
      {p.se_descuenta && valores.some(v => v.neto) && <Estado tono="aviso"><strong>Si contratas el trabajo, te descontamos el valor de la visita.</strong></Estado>}

      <h1 style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.25, margin: '4px 0 12px' }}>{p.titulo}</h1>
      <Tarjeta>
        {p.introduccion && <TextoFormato texto={p.introduccion} style={{ ...TEXTO, marginBottom: 12 }} />}
        {([['Dónde', p.lugar], ['Duración', p.duracion], ['Horario', p.horario], ['Recibes', p.entrega]] as const).filter(([, v]) => v).map(([k, v]) => (
          <div key={k} style={{ display: 'flex', gap: 12, fontSize: 14, padding: '3px 0' }}><span style={{ width: 72, flexShrink: 0, color: C.muted }}>{k}</span><span>{v}</span></div>
        ))}
      </Tarjeta>
      {p.incluye && <Tarjeta titulo="Qué incluye"><Lista texto={p.incluye} /></Tarjeta>}
      {p.no_incluye && <Tarjeta titulo="No incluye"><Lista texto={p.no_incluye} /></Tarjeta>}
      {p.forma_pago && !pideTransferencia && valores.some(v => v.neto) && <Tarjeta titulo="Forma de pago"><p style={{ ...TEXTO, margin: 0 }}>{p.forma_pago}</p></Tarjeta>}
      {p.condiciones && <Tarjeta titulo="Condiciones"><Lista texto={p.condiciones} /></Tarjeta>}
      {p.con_aclaraciones && <Tarjeta titulo="Importante"><TextoFormato texto={textoImportante(empresa, d.importante)} style={TEXTO} /></Tarjeta>}
      {(d.aclaraciones || '').trim() && (
        <TarjetaPlegable titulo="Aclaraciones y garantías" abierta={verMas} onAlternar={() => setVerMas(v => !v)}><TextoFormato texto={d.aclaraciones!} style={TEXTO} /></TarjetaPlegable>
      )}

      {modo === 'aceptar' && porAceptar && (
        <div ref={formulario}>
          <Tarjeta titulo="Aceptar y firmar">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {p.valores.length > 1 && (
                <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
                  <legend style={{ fontSize: 14, fontWeight: 600, marginBottom: 6, padding: 0 }}>¿Qué visita quieres?</legend>
                  {p.valores.map(v => (
                    <label key={v.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 12px', borderRadius: 8, fontSize: 14, cursor: 'pointer', border: `1px solid ${f.valor_id === v.id ? C.ink : C.line}` }}>
                      <input type="radio" name="valor" checked={f.valor_id === v.id} onChange={() => poner({ valor_id: v.id })} style={{ accentColor: C.ink }} />
                      <span style={{ flex: 1 }}>{v.nombre}</span><strong>{totalVisita(v, p.moneda)}</strong>
                    </label>
                  ))}
                </fieldset>
              )}
              {campo('nombre', 'Nombre y apellido', { autoComplete: 'name' })}
              {campo('telefono', 'Teléfono', { type: 'tel', autoComplete: 'tel' })}
              {campo('direccion', 'Dirección de la visita', { autoComplete: 'street-address', placeholder: 'Calle, número y comuna' })}
              <label style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>¿Qué necesitas revisar?
                <textarea style={{ ...input, marginTop: 5, resize: 'vertical', fontWeight: 400 }} rows={3} value={f.necesita} onChange={e => poner({ necesita: e.target.value })} />
              </label>
              {campo('horario', 'Día y horario que te acomoda (opcional)')}
              {campo('correo', 'Correo (opcional)', { type: 'email', autoComplete: 'email' })}
              {campo('rut', 'RUT, para la boleta o factura (opcional)')}
              <div>
                <p style={{ fontSize: 14, fontWeight: 600, margin: '0 0 6px' }}>Firma</p>
                <FirmaPad onChange={firma => poner({ firma })} colorBorde="#c4c4c0" colorTexto={C.muted} />
              </div>
              <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, color: C.muted }}>
                <input type="checkbox" checked={conforme} onChange={e => setConforme(e.target.checked)} style={{ marginTop: 3 }} />
                <span>Acepto la propuesta{elegido ? ` «${elegido.nombre}»${elegido.neto ? ` por ${totalVisita(elegido, p.moneda)} con IVA` : ', sin costo,'}` : ''} y sus condiciones.</span>
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" style={{ ...btnSec, flex: '0 0 auto', padding: '0 18px' }} onClick={() => setModo('ver')}>Volver</button>
                <BotonAceptar enviando={enviando} onClick={aceptar}>Firmar y enviar</BotonAceptar>
              </div>
            </div>
          </Tarjeta>
        </div>
      )}

      <Contacto vendedor={d.vendedor} empresa={empresa} asunto="Propuesta de visita técnica" sobre="la propuesta de visita técnica" descargar={descargarPDF} descargando={genPDF} />
    </Hoja>
  );
}
