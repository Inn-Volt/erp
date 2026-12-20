'use client';

/** Un informe de servicio abierto, a pantalla completa. */

import { useParams, useRouter } from 'next/navigation';
import InformeTerreno from '@/components/informes/servicio/InformeTerreno';

export default function InformePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  return <InformeTerreno id={id} onCerrar={() => router.push('/informes')} />;
}
