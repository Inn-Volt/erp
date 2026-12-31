'use client';

// Doble factor: además de la contraseña, el código de 6 números de una app del celular (Google
// Authenticator, Authy, 1Password…). Es opcional por persona; desde que lo activa, la base (fase 47) y
// las rutas del servidor (lib/authServidor.ts) no le entregan nada a una sesión sin código.

import { supabase } from '@/lib/supabase';

/** ¿Entró con la contraseña y le falta el código? (Lo dice la sesión guardada: sirve sin señal.) */
export async function faltaCodigo(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    return data?.currentLevel === 'aal1' && data.nextLevel === 'aal2';
  } catch { return false; }   // sesión ilegible: que la pantalla siga; quien decide es el servidor
}

export const soloCodigo = (t: string) => t.replace(/\D/g, '').slice(0, 6);

export const errorDeCodigo = (m: string) => /invalid|expired/i.test(m)
  ? 'Ese código no es correcto o ya cambió. Prueba con el que aparece ahora.'
  : /rate|too many|429/i.test(m) ? 'Demasiados intentos. Espera unos minutos.' : m;

/** Comprueba el código con el factor activado: la sesión queda completa. Lanza el error para mostrar. */
export async function entrarConCodigo(codigo: string): Promise<void> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  const factor = data?.totp[0];
  if (error || !factor) throw new Error('No se pudo comprobar. Intenta de nuevo.');
  const r = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: codigo });
  if (r.error) throw new Error(errorDeCodigo(r.error.message));
}
