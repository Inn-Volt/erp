'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { isAuthRetryableFetchError, type User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { faltaCodigo } from '@/lib/dobleFactor';

export function useAuth(requireAuth = true) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  /** La sesión está guardada, pero venció y no hay señal para renovarla. */
  const [sinSenal, setSinSenal] = useState(false);

  useEffect(() => {
    let vivo = true;
    let otraVez: ReturnType<typeof setTimeout> | undefined;
    // Renovar la sesión se intenta por medio minuto: sin señal, se avisa antes.
    const aviso = setTimeout(() => { if (!navigator.onLine) setSinSenal(true); }, 1500);

    const revisar = async () => {
      clearTimeout(otraVez);
      const { data, error } = await supabase.auth.getSession()
        .catch((e: unknown) => ({ data: { session: null }, error: e }));
      if (!vivo) return;
      clearTimeout(aviso);
      // Sin señal no es lo mismo que haber salido: se espera, en vez de mandar a la entrada.
      if (!data.session && error && (isAuthRetryableFetchError(error) || !navigator.onLine)) {
        setSinSenal(true);
        otraVez = setTimeout(revisar, 10_000);
        return;
      }
      setSinSenal(false);
      // Entró con su contraseña pero falta el código del celular (lib/dobleFactor.ts).
      if (requireAuth && data.session && await faltaCodigo()) { if (vivo) router.replace('/login'); return; }
      if (!vivo) return;
      setUser(data.session?.user ?? null);
      setLoading(false);
      if (requireAuth && !data.session) router.replace('/login');
    };
    revisar();
    window.addEventListener('online', revisar);

    const { data: sub } = supabase.auth.onAuthStateChange((ev, session) => {
      if (ev === 'INITIAL_SESSION') return;   // la primera la resuelve revisar()
      setUser(session?.user ?? null);
      if (requireAuth && !session) router.replace('/login');
    });

    return () => {
      vivo = false;
      clearTimeout(aviso); clearTimeout(otraVez);
      window.removeEventListener('online', revisar);
      sub.subscription.unsubscribe();
    };
  }, [requireAuth, router]);

  const logout = async () => {
    await supabase.auth.signOut();
    router.replace('/login');
  };

  const userName = user?.user_metadata?.nombre
    || user?.user_metadata?.full_name
    || user?.email?.split('@')[0]
    || 'Admin';

  return { user, loading, sinSenal, logout, userName };
}
