'use client';

/**
 * Fotos de los informes, a prueba de mala señal (fase 34).
 * Una sala eléctrica o un subterráneo suelen no tener internet: la foto se achica y queda guardada
 * en el teléfono (IndexedDB) al tiro, y se sube sola cuando hay señal. Su nombre en el servidor se
 * decide al sacarla, así el informe ya la trae enlazada aunque todavía no haya subido.
 */

import { comprimirImagen, fotosService, pathNuevo } from '@/services/fotos';

interface EnCola { path: string; carpeta: string; blob: Blob; tipo: string }

const BD = 'innvolt-fotos', TABLA = 'cola';
/** Respaldo si el navegador no deja usar IndexedDB (modo privado): dura mientras la página esté abierta. */
const memoria = new Map<string, EnCola>();
/** Vista previa de lo sacado en este teléfono: se ve sin esperar la subida. */
const vistas = new Map<string, string>();

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(BD, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABLA, { keyPath: 'path' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}
async function enTabla<T>(modo: IDBTransactionMode, pedir: (t: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const bd = await abrir();
  try {
    return await new Promise<T>((ok, mal) => {
      const tx = bd.transaction(TABLA, modo);
      const r = pedir(tx.objectStore(TABLA));
      tx.oncomplete = () => ok(r.result);
      tx.onerror = () => mal(tx.error);
      tx.onabort = () => mal(tx.error);
    });
  } finally { bd.close(); }
}

async function guardar(f: EnCola) {
  try { await enTabla('readwrite', t => t.put(f)); } catch { memoria.set(f.path, f); }
}
async function quitar(path: string) {
  memoria.delete(path);
  try { await enTabla('readwrite', t => t.delete(path)); } catch { /* sin IndexedDB */ }
}
async function deCarpeta(carpeta: string): Promise<EnCola[]> {
  const guardadas = await enTabla<EnCola[]>('readonly', t => t.getAll()).catch(() => []);
  return [...guardadas, ...memoria.values()].filter(f => f.carpeta === carpeta);
}

const yaSubida = (e: unknown) => /already exists|duplicate/i.test(e instanceof Error ? e.message : String((e as { message?: string })?.message || e));
/** Una subida a la vez por carpeta (la señal, el reloj y la pantalla pueden pedirla juntos). */
const subiendo = new Map<string, Promise<number>>();

export const colaFotos = {
  /** La deja en el teléfono, lista para subir. Devuelve el path que tendrá en el servidor. */
  async agregar(carpeta: string, archivo: Blob, o: { comprimir?: boolean; ext?: string } = {}): Promise<string> {
    const blob = o.comprimir === false ? archivo : await comprimirImagen(archivo);
    const path = pathNuevo(carpeta, o.ext);
    vistas.set(path, URL.createObjectURL(blob));
    await guardar({ path, carpeta, blob, tipo: o.comprimir === false ? archivo.type : 'image/jpeg' });
    return path;
  },
  /** Sube lo pendiente de un informe. Devuelve cuántas quedan sin subir. */
  subir(carpeta: string): Promise<number> {
    const enCurso = subiendo.get(carpeta);
    if (enCurso) return enCurso;
    const p = (async () => {
      // Se vuelve a mirar la cola hasta que no haya nada nuevo: puede entrar otra foto mientras sube una.
      const intentadas = new Set<string>();
      for (;;) {
        const enCola = await deCarpeta(carpeta);
        for (const f of enCola) if (!vistas.has(f.path)) vistas.set(f.path, URL.createObjectURL(f.blob));
        const f = enCola.find(x => !intentadas.has(x.path));
        if (!f || !navigator.onLine) return enCola.length;
        intentadas.add(f.path);
        try { await fotosService.subirEn(f.path, f.blob, f.tipo); await quitar(f.path); }
        catch (e) { if (yaSubida(e)) await quitar(f.path); }
      }
    })().finally(() => subiendo.delete(carpeta));
    subiendo.set(carpeta, p);
    return p;
  },
  pendientes: async (carpeta: string) => (await deCarpeta(carpeta)).length,
  vista: (path: string): string | undefined => vistas.get(path),
  /** La borra del teléfono y del servidor. */
  async eliminar(...paths: string[]) {
    for (const p of paths) {
      await quitar(p);
      const v = vistas.get(p);
      if (v) { URL.revokeObjectURL(v); vistas.delete(p); }
    }
    await fotosService.eliminar(...paths);
  },
};
