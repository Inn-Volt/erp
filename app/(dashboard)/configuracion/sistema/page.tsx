'use client';

/** Configuración → Sistema: la inteligencia artificial, los avisos al celular, el respaldo y los errores de la app. */

import PageHeader from '@/components/PageHeader';
import AdminSistema from '@/components/AdminSistema';
import AvisosCelularAdmin from '@/components/AvisosCelularAdmin';
import IAEstadoCard from '@/components/IAEstadoCard';

export default function SistemaPage() {
  return (
    <div className="anim-in">
      <PageHeader title="Sistema" subtitle="Inteligencia artificial, avisos al celular y respaldo de los datos." />
      <div className="flex flex-col gap-3">
        <IAEstadoCard />
        <AvisosCelularAdmin />
        <AdminSistema />
      </div>
    </div>
  );
}
