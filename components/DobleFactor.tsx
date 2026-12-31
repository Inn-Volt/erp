'use client';

/** Mi cuenta → Doble factor: activarlo (QR y primer código) o quitarlo. */

import { useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldCheck, ShieldOff } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { errorDeCodigo, soloCodigo } from '@/lib/dobleFactor';
import { confirmar } from '@/components/Dialogos';
import { useToast } from '@/hooks/useToast';

export default function DobleFactor() {
  const { success, error: toastError } = useToast();
  const [activo, setActivo] = useState<string | null | undefined>(undefined);   // undefined: aún no se sabe
  const [nuevo, setNuevo] = useState<{ id: string; qr: string; clave: string } | null>(null);
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    if (data) setActivo(data.totp[0]?.id ?? null);
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const correr = async (accion: () => Promise<void>) => {
    setOcupado(true);
    try { await accion(); } catch (e) { toastError(e instanceof Error ? errorDeCodigo(e.message) : 'No se pudo'); }
    finally { setOcupado(false); }
  };

  const empezar = () => correr(async () => {
    // Un intento anterior sin terminar no deja empezar otro: se borra.
    const { data: lista } = await supabase.auth.mfa.listFactors();
    for (const f of lista?.all ?? []) if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'InnVolt ERP' });
    if (error) throw error;
    setNuevo({ id: data.id, qr: data.totp.qr_code, clave: data.totp.secret }); setCodigo('');
  });

  const activar = () => correr(async () => {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: nuevo!.id, code: codigo });
    if (error) throw error;
    setNuevo(null); success('Doble factor activado'); await cargar();
  });

  const quitar = async () => {
    if (!(await confirmar('¿Quitar el doble factor? Tu cuenta quedará protegida solo por la contraseña.'))) return;
    await correr(async () => {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: activo! });
      if (error) throw error;
      success('Doble factor quitado'); await cargar();
    });
  };

  return (
    <div id="doble-factor" className="panel-y" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <p className="section-label" style={{ margin: 0 }}><ShieldCheck size={15} /> Doble factor</p>
      {activo ? (<>
        <p style={{ margin: 0, fontSize: 'var(--fs-md)', color: 'var(--text)' }}><b style={{ color: 'var(--success)' }}>Activado.</b> Para entrar se pide tu contraseña y el código del celular.</p>
        <button className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-end' }} onClick={quitar} disabled={ocupado}><ShieldOff size={14} /> Quitar</button>
      </>) : nuevo ? (<>
        <p style={{ margin: 0, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>1. En tu app de códigos (Google Authenticator, Authy…), agrega una cuenta y escanea esto:</p>
        <img src={nuevo.qr} alt="Código QR para la app de códigos" width={180} height={180} style={{ alignSelf: 'center', background: '#fff', padding: 8, borderRadius: 8 }} />
        <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--muted)', overflowWrap: 'anywhere' }}>¿Estás en el mismo celular? Copia esta clave en la app: <b style={{ color: 'var(--text)', userSelect: 'all' }}>{nuevo.clave}</b></p>
        <label><span className="label-muted">2. Escribe los 6 números que muestra</span>
          <input className="input" value={codigo} onChange={e => setCodigo(soloCodigo(e.target.value))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" /></label>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn btn-ghost" onClick={() => setNuevo(null)} disabled={ocupado}>Cancelar</button>
          <button className="btn btn-primary" onClick={activar} disabled={ocupado || codigo.length !== 6}>{ocupado ? <Loader2 size={14} className="iv-spin" /> : <ShieldCheck size={14} />} Activar</button>
        </div>
      </>) : (<>
        <p style={{ margin: 0, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>Aunque alguien sepa tu contraseña, no podrá entrar sin tu celular. Muy recomendado si administras el ERP.</p>
        <button className="btn btn-primary" style={{ alignSelf: 'flex-end' }} onClick={empezar} disabled={ocupado || activo === undefined}>{ocupado ? <Loader2 size={14} className="iv-spin" /> : <ShieldCheck size={14} />} Activar</button>
      </>)}
    </div>
  );
}
