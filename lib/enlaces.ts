/**
 * A dónde lleva cada cosa. Una cotización aprobada es un trabajo y se abre en su ficha; las demás, en
 * el cotizador. Así todas las pantallas mandan al mismo lugar.
 */
export const enlaceTrabajo = (id: string, parte?: 'costos' | 'cobranza' | 'documentos') => `/trabajos/${id}${parte ? `?ver=${parte}` : ''}`;
export const enlaceCotizacion = (c: { id: string; estado?: string | null }) => (c.estado === 'Aprobada' ? enlaceTrabajo(c.id) : `/cotizador?edit=${c.id}`);
export const enlaceCliente = (id: string) => `/clientes/${id}`;
