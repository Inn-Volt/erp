'use client';

import { RotateCcw, WifiOff } from 'lucide-react';
import { Vacio } from '@/components/Piezas';

/** Lo que se muestra cuando no se pudieron leer los datos: nunca ceros ni «no hay», y con cómo reintentar. */
export default function NoCargo({ titulo = 'No se pudo cargar', onReintentar, children }: { titulo?: string; onReintentar: () => void; children?: React.ReactNode }) {
  return (
    <section className="panel-y" role="alert">
      <Vacio icono={WifiOff} titulo={titulo} accion={<button type="button" className="btn btn-ghost" onClick={onReintentar}><RotateCcw size={14} /> Reintentar</button>}>
        {children || 'Revisa tu conexión a internet. Tus datos no cambiaron.'}
      </Vacio>
    </section>
  );
}
