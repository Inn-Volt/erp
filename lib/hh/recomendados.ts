/**
 * Las tarifas y las horas recomendadas (diciembre de 2026) para «Mercado vs InnVolt». Son una propuesta:
 * la base solo cambia cuando alguien las aplica en la pantalla, donde se pueden editar antes. Netas,
 * sin IVA ni materiales. Los cargos y los trabajos se buscan por nombre.
 *
 * Por qué bajan algunas horas: en el recableado, los sistemas solares, la batería y el kit de 4 cámaras
 * parecían contadas dos veces (56 horas entre dos personas se cargaban como 56 de cada una). La
 * configuración del NVR y el levantamiento van sin ayudante: la ficha dice una persona.
 */

/** Estimación: se cambia por las horas que de verdad se cobran en un mes. */
export const HORAS_RECOMENDADAS = 100;
/** Cuándo se consultaron los precios de mercado. */
export const FECHA_MERCADO = '2026-12-21';

/** La tarifa por hora, en la moneda del cargo (UF, o USD en software). */
export const CARGOS_RECOMENDADOS: { nombre: string; tarifa: number }[] = [
  { nombre: 'Ayudante eléctrico', tarifa: 0.4 },
  { nombre: 'Maestro electricista', tarifa: 0.55 },
  { nombre: 'Instalador eléctrico SEC (declara TE1/TE4)', tarifa: 0.75 },
  { nombre: 'Técnico instalador solar FV', tarifa: 0.6 },
  { nombre: 'Técnico CCTV / control de acceso', tarifa: 0.55 },
  { nombre: 'Técnico redes y cableado estructurado', tarifa: 0.55 },
  { nombre: 'Técnico integración (domótica / pantallas)', tarifa: 0.6 },
  { nombre: 'Desarrollador full stack', tarifa: 35 },
  { nombre: 'Integración de sistemas / arquitectura', tarifa: 47 },
  { nombre: 'Diseño UI / UX (dashboards, web)', tarifa: 30 },
  { nombre: 'Gestión de proyecto / administración', tarifa: 0.75 },
];

/** Precio publicado por unidad. Es una referencia: no siempre incluye lo mismo. */
interface Mercado { min: number; max: number; fuente: string }
export interface TrabajoRecomendado {
  categoria: string;
  nombre: string;
  /** Horas de mercado del cargo principal y del ayudante, por unidad. */
  hh: number;
  hhApoyo: number;
  mercado?: Mercado;
  /** Todavía no existe: se crea al aplicar, con estos cargos. */
  nuevo?: { unidad: string; cargo: string; apoyo: string; tipoTarea: string };
}

const t = (categoria: string, nombre: string, hh: number, hhApoyo = 0, mercado?: Mercado): TrabajoRecomendado => ({ categoria, nombre, hh, hhApoyo, mercado });

export const TRABAJOS_RECOMENDADOS: TrabajoRecomendado[] = [
  t('Electricidad', 'Visita técnica / diagnóstico', 2, 0, { min: 20000, max: 50000, fuente: 'academiaxray.cl (planilla InnVolt): evaluación' }),
  t('Electricidad', 'Urgencia eléctrica (falla, sin luz)', 4),
  t('Electricidad', 'Punto nuevo enchufe/interruptor a la vista', 1, 1, { min: 15000, max: 30000, fuente: 'duplos.cl, 29-11-2026: por punto; puede no incluir canalización' }),
  { ...t('Electricidad', 'Punto a la vista, 10 o más en la misma visita', 0.67, 0.67, { min: 15000, max: 30000, fuente: 'duplos.cl, 29-11-2026: por punto; puede no incluir canalización' }),
    nuevo: { unidad: 'punto', cargo: 'Maestro electricista', apoyo: 'Ayudante eléctrico', tipoTarea: 'terreno' } },
  t('Electricidad', 'Punto nuevo embutido en muro', 2, 2),
  t('Electricidad', 'Instalación luminaria / foco LED', 1),
  t('Electricidad', 'Cambio tablero domiciliario (hasta 12 circuitos)', 8, 6, { min: 90000, max: 160000, fuente: 'genzclima.com: publicación antigua; no detalla circuitos' }),
  { ...t('Electricidad', 'Cambio tablero simple (mismo lugar, hasta 6 circuitos)', 4, 4, { min: 90000, max: 160000, fuente: 'genzclima.com: publicación antigua; no detalla circuitos' }),
    nuevo: { unidad: 'tablero', cargo: 'Instalador eléctrico SEC (declara TE1/TE4)', apoyo: 'Ayudante eléctrico', tipoTarea: 'terreno' } },
  t('Electricidad', 'Normalización tablero + rotulado', 6),
  t('Electricidad', 'Mantención preventiva tablero comercio', 4, 4),
  t('Electricidad', 'Regularización + declaración TE1 (sin obras)', 5, 0, { min: 100000, max: 170000, fuente: 'cronoshare.cl (planilla InnVolt)' }),
  t('Electricidad', 'TE1 tras reforma con adecuaciones menores', 10, 0, { min: 180000, max: 300000, fuente: 'cronoshare.cl (planilla InnVolt)' }),
  t('Electricidad', 'Recableado casa ~80 m²', 28, 28, { min: 700000, max: 1400000, fuente: 'obramaestra.com, 2026: mano de obra, casa de 80 a 100 m²' }),
  t('Electricidad', 'Aumento de capacidad de empalme', 10),
  t('Electricidad', 'Cargador auto eléctrico domiciliario (sin equipo)', 14, 0, { min: 400000, max: 800000, fuente: 'academiaxray.cl (planilla InnVolt): instalación básica' }),
  t('Solar', 'Sistema on-grid 3 kWp', 14, 14),
  t('Solar', 'Sistema on-grid 5 kWp', 20, 20),
  t('Solar', 'Sistema híbrido 5 kWp + batería', 26, 26),
  t('Solar', 'Declaración TE4 / net billing', 8),
  t('Solar', 'Batería de respaldo (sin paneles)', 8, 8),
  t('Solar', 'Mantención / limpieza paneles + revisión inversor', 3, 3),
  t('CCTV y acceso', 'Cámara IP cableada (canalización + montaje)', 3, 3, { min: 80000, max: 200000, fuente: 'cronoshare.cl, 2026: costo de instalar una cámara' }),
  t('CCTV y acceso', 'Configuración NVR + app + usuarios', 2),
  t('CCTV y acceso', 'Kit 4 cámaras completo', 8, 8, { min: 60000, max: 120000, fuente: 'ferreteriaukra.cl, 2026: gama baja, casa' }),
  t('CCTV y acceso', 'Control de acceso 1 puerta (lector + cerradura + fuente)', 7, 7),
  t('CCTV y acceso', 'Videoportero / citófono', 4, 4),
  t('Redes', 'Punto de red Cat6 (tendido + ponchado + prueba)', 1.25, 1.25),
  t('Redes', 'Rack / gabinete + patch panel + ordenamiento', 6),
  t('Redes', 'Access point WiFi instalado y configurado', 1.5),
  t('Redes', 'Configuración router / switch / VLAN pyme', 4),
  t('Domótica', 'Interruptor / enchufe inteligente', 0.75),
  t('Domótica', 'Configuración app, escenas y automatizaciones', 4),
  t('Pantallas LED', 'Montaje pantalla LED / TV comercial', 4),
  t('Pantallas LED', 'Configuración software de contenidos', 3),
  t('Software', 'Landing page (1 página)', 25),
  t('Software', 'Sitio corporativo 5–7 páginas', 60),
  t('Software', 'Diseño UI de dashboard', 30),
  t('Software', 'Dashboard web (datos, gráficos, filtros, login)', 80),
  t('Software', 'Integración con API externa', 40),
  t('Software', 'App web a medida (MVP)', 220),
  t('Software', 'Soporte y mantención mensual', 8),
  t('Gestión', 'Levantamiento técnico + cotización compleja', 4),
  t('Software', 'Integración audio pantallas', 4),
];
