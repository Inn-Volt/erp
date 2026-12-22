/**
 * Supabase entrega como máximo 1.000 filas por consulta, sin avisar que cortó. Esto pide de a mil
 * hasta que se acaban. La consulta debe tener un orden fijo (termina con `.order('id')` o similar),
 * o entre una página y otra se podrían repetir o perder filas.
 *   const { data, error } = await leerTodo<Abono>((a, b) => supabase.from('abonos').select('*').order('id').range(a, b));
 */
const PAGINA = 1000;

export async function leerTodo<T>(
  pedir: (desde: number, hasta: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const data: T[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const r = await pedir(desde, desde + PAGINA - 1);
    if (r.error) return { data, error: r.error };
    data.push(...((r.data || []) as T[]));
    if ((r.data?.length || 0) < PAGINA) return { data, error: null };
  }
}
