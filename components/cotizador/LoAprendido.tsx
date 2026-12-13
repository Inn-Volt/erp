'use client';

/**
 * «Lo aprendido» (fase 29): qué pasó en los últimos trabajos cerrados del mismo tipo (materiales y
 * horas propias contra lo cotizado, valor de la hora propia). Solo informa; no cambia precios.
 */

import { useEffect, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { useFase } from '@/lib/fases';
import type { Aprendizaje } from '@/lib/horaPropia';
import { cierresService } from '@/services/cierres';
import { formatCLP } from '@/utils';
import s from './LoAprendido.module.css';

const signo = (v: number) => `${v > 0 ? '+' : ''}${String(v).replace('.', ',')} %`;

export default function LoAprendido({ tipoTrabajo }: { tipoTrabajo: string | null | undefined }) {
  const fase29 = useFase(29);
  const [a, setA] = useState<{ tipo: string; datos: Aprendizaje | null } | null>(null);
  useEffect(() => {
    if (!fase29 || !tipoTrabajo) return;
    let vivo = true;
    cierresService.aprendizajeDe(tipoTrabajo).then(datos => { if (vivo) setA({ tipo: tipoTrabajo, datos }); });
    return () => { vivo = false; };
  }, [fase29, tipoTrabajo]);
  const d = a && a.tipo === tipoTrabajo ? a.datos : null;
  if (!a || !d) return null;
  const partes = [
    d.materiales !== null && `materiales ${signo(d.materiales)}`,
    d.horasPropias !== null && `horas propias ${signo(d.horasPropias)}`,
    d.valorHoraPropia !== null && `hora propia ${formatCLP(d.valorHoraPropia)}`,
  ].filter(Boolean);
  if (!partes.length) return null;
  return (
    <p className={s.linea}><Lightbulb size={13} aria-hidden />
      <span>Lo aprendido en {d.trabajos === 1 ? 'el último trabajo' : `los últimos ${d.trabajos} trabajos`} de {a.tipo.toLowerCase()}: {partes.join(' · ')}.</span></p>
  );
}
