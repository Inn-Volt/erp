// POST /api/usuarios/[id]/doble-factor — quitar el doble factor a quien perdió su celular.
// El propio se quita en Mi cuenta (ahí se pide tener la sesión con código).

import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { sesionConPermisos, tienePermiso, noAutorizado, sinPermiso, soloAdminSobreAdmin } from '@/lib/authServidor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: 'Usuario inválido.' }, { status: 400 });
  const ses = await sesionConPermisos(req);
  if (!ses) return noAutorizado();
  if (ses.permisos === null || !tienePermiso(ses.permisos, 'usuarios.gestionar')) return sinPermiso();
  if (id === ses.user.id) return NextResponse.json({ error: 'El tuyo se quita en Mi cuenta.' }, { status: 400 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Falta SUPABASE_SERVICE_ROLE_KEY en el servidor.' }, { status: 503 });
  }

  const admin = getSupabaseAdmin();
  if (!(await soloAdminSobreAdmin(admin, ses.permisos, id))) return sinPermiso();
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: id });
  if (error) return NextResponse.json({ error: 'No se pudo leer: ' + error.message }, { status: 502 });
  for (const f of data.factors) {
    const r = await admin.auth.admin.mfa.deleteFactor({ userId: id, id: f.id });
    if (r.error) return NextResponse.json({ error: 'No se pudo quitar: ' + r.error.message }, { status: 502 });
  }
  return NextResponse.json({ ok: true, quitados: data.factors.length });
}
