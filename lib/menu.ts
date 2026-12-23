/**
 * El orden de la app, en un solo lugar: el menú, la página de Configuración y lo que se puede crear.
 * De aquí salen el menú lateral, la barra del celular, el buscador (Ctrl+K), el botón «Crear» y el
 * rótulo de cada pantalla (PageHeader), así que siempre dicen lo mismo.
 *
 *  · El menú sigue el trabajo: se vende (Ventas), se hace (Trabajos) y se cobra (Finanzas).
 *  · Lo que se ajusta de vez en cuando (precios, plantillas, usuarios) vive en Configuración.
 */

import {
  Banknote, BarChart3, Boxes, Building2, CalendarDays, ClipboardCheck, ClipboardList, Cog,
  FileCog, FileText, FolderKanban, HandCoins, HardHat, History, Home, Inbox, Landmark, ListTodo, MapPinned, MonitorCog, Network,
  NotebookPen, Receipt, Settings, ShieldCheck, ShoppingCart, SlidersHorizontal, UserCog, UserPlus, Users, Wallet, Wrench,
  type LucideIcon,
} from 'lucide-react';
import { encendido } from '@/lib/modulos';

export interface Opcion {
  href: string;
  label: string;
  /** Para qué sirve, en una frase (al pasar el mouse, en Configuración y en el buscador, que también busca por ella). */
  ayuda: string;
  icono: LucideIcon;
  /** Basta con tener uno para verla (sin lista: siempre visible). */
  permisos?: string[];
  /** Módulo que se puede apagar (lib/modulos.ts). */
  modulo?: string;
  /** Otras direcciones que son parte de esta pantalla: la visita es de la Agenda. */
  tambien?: string[];
}
export interface Grupo { grupo: string; items: Opcion[] }

/** Configuración: cada ficha es una pantalla, agrupadas por lo que se quiere ajustar. */
export const CONFIGURACION: Grupo[] = [
  { grupo: 'Precios', items: [
    { href: '/biblioteca', label: 'Biblioteca de precios', icono: Boxes, ayuda: 'Materiales, mano de obra y recetas con sus costos, para cotizar.', permisos: ['biblioteca.ver'] },
  ] },
  { grupo: 'Documentos', items: [
    { href: '/cotizador/plantillas', label: 'Plantillas de cotización', icono: NotebookPen, ayuda: 'Los textos con que parte cada cotización (introducción, aclaraciones).', permisos: ['cotizaciones.aprobar'] },
    { href: '/cotizador/ajustes', label: 'Ajustes de cotización', icono: SlidersHorizontal, ayuda: 'Validez, garantías, forma de pago y numeración.', permisos: ['cotizaciones.aprobar'] },
    { href: '/plantillas-informe', label: 'Plantillas de informe', icono: FileCog, ayuda: 'Formularios de los informes de visita y del acta de entrega.', permisos: ['cotizaciones.aprobar', 'configuracion.gestionar'] },
  ] },
  { grupo: 'Empresa', items: [
    { href: '/configuracion/empresa', label: 'Datos de la empresa', icono: Building2, ayuda: 'Razón social, contacto y cuenta para transferencias que salen en los documentos.', permisos: ['configuracion.gestionar'] },
    { href: '/configuracion/sistema', label: 'Sistema', icono: MonitorCog, ayuda: 'Inteligencia artificial, avisos al celular y respaldo de los datos.', permisos: ['configuracion.gestionar'] },
  ] },
  { grupo: 'Equipo y acceso', items: [
    { href: '/usuarios', label: 'Usuarios', icono: UserCog, ayuda: 'Quién entra al sistema y con qué roles.', permisos: ['usuarios.ver', 'usuarios.gestionar'] },
    { href: '/roles', label: 'Roles y permisos', icono: ShieldCheck, ayuda: 'Qué puede ver y hacer cada rol.', permisos: ['roles.gestionar'] },
    { href: '/personas', label: 'Personas y competencias', icono: Network, ayuda: 'Competencias y certificaciones de cada persona del equipo.', permisos: ['personas.ver', 'personas.gestionar'], modulo: 'personas' },
    { href: '/auditoria', label: 'Auditoría', icono: History, ayuda: 'Quién creó, cambió o eliminó qué, y cuándo.', permisos: ['auditoria.ver'] },
  ] },
];

const OPCIONES_CONFIG = CONFIGURACION.flatMap(g => g.items);
/** Entra a Configuración quien puede abrir al menos una de sus fichas. */
export const PERMISOS_CONFIGURACION = [...new Set(OPCIONES_CONFIG.filter(o => !o.modulo || encendido(o.modulo)).flatMap(o => o.permisos || []))];

/** El menú. El grupo sin nombre va suelto, arriba o al final. */
export const MENU: Grupo[] = [
  { grupo: '', items: [
    { href: '/inicio', label: 'Inicio', icono: Home, ayuda: 'Lo que toca hoy: lo urgente primero, con su botón para resolverlo.' },
    { href: '/dashboard', label: 'Resultados', icono: BarChart3, ayuda: 'Ventas, cobranza y meta del mes, de un vistazo.', permisos: ['dashboard.ver'] },
  ] },
  { grupo: 'Ventas', items: [
    { href: '/solicitudes', label: 'Solicitudes', icono: Inbox, ayuda: 'Los requerimientos que llegan de los clientes, antes de cotizar.', permisos: ['solicitudes.ver'] },
    { href: '/agenda', label: 'Agenda', icono: CalendarDays, ayuda: 'Visitas técnicas y citas del equipo, en calendario.', permisos: ['agenda.ver'], tambien: ['/visita'] },
    { href: '/cotizador/historial', label: 'Cotizaciones', icono: FileText, ayuda: 'Todas las cotizaciones: buscar, seguir, aprobar o rechazar.', permisos: ['cotizaciones.ver'], tambien: ['/cotizador'] },
    { href: '/clientes', label: 'Clientes', icono: Users, ayuda: 'La ficha de cada cliente: datos, cotizaciones, trabajos y lo que debe.', permisos: ['clientes.ver'] },
  ] },
  { grupo: 'Trabajos', items: [
    { href: '/trabajos', label: 'Trabajos', icono: ClipboardCheck, ayuda: 'Cada cotización aprobada: avance, gastos reales, cobro y cierre.', permisos: ['cotizaciones.ver'] },
    { href: '/proyectos', label: 'Proyectos', icono: FolderKanban, ayuda: 'Obras grandes que juntan varias cotizaciones.', permisos: ['proyectos.ver', 'proyectos.gestionar'] },
    { href: '/informes', label: 'Informes', icono: ClipboardList, ayuda: 'El informe para el cliente, hecho en terreno con fotos, dictado e IA.', permisos: ['informes.ver', 'informes.crear'] },
    { href: '/tareas', label: 'Tareas', icono: ListTodo, ayuda: 'Pendientes internos del equipo, con responsable y fecha.' },
    // Apagados (lib/modulos.ts): siguen aquí para encenderlos sin tocar el menú.
    { href: '/mis-ot', label: 'Mis OT', icono: Wrench, ayuda: 'Las órdenes de trabajo asignadas a ti.', permisos: ['ot.ejecutar'], modulo: 'ot' },
    { href: '/ordenes', label: 'Órdenes de trabajo', icono: Cog, ayuda: 'Lo que hay que ejecutar en terreno: visitas, informes y cierre.', permisos: ['ot.ver', 'ot.ejecutar'], modulo: 'ot' },
    { href: '/bodega', label: 'Bodega', icono: Boxes, ayuda: 'Stock de materiales por bodega, entradas, salidas y equipos con serie.', permisos: ['bodega.ver', 'bodega.mover'], modulo: 'bodega' },
  ] },
  { grupo: 'Finanzas', items: [
    { href: '/finanzas', label: 'Finanzas del mes', icono: Landmark, ayuda: 'Lo que entra, lo que sale, los impuestos y lo que queda cada mes; y los libros para el contador.',
      permisos: ['gastos.aprobar', 'configuracion.gestionar', 'compras.ver', 'compras.gestionar', 'facturacion.gestionar'] },
    { href: '/facturacion', label: 'Cobranza', icono: Wallet, ayuda: 'Lo que te deben de cada trabajo: abonos, saldos y atrasos.', permisos: ['facturacion.ver', 'facturacion.gestionar'] },
    { href: '/gastos', label: 'Gastos', icono: Receipt, ayuda: 'Rendir gastos con boleta, anticipos y fondos del equipo.', permisos: ['gastos.crear', 'gastos.ver_todos', 'gastos.aprobar'] },
    { href: '/compras', label: 'Compras', icono: ShoppingCart, ayuda: 'Facturas y boletas de proveedores: IVA crédito y lo que falta pagar.', permisos: ['compras.ver', 'compras.gestionar'] },
    { href: '/equipo', label: 'Mano de obra y costos', icono: HardHat, ayuda: 'Sueldos, externos, gastos fijos y de terreno: lo que vale la hora, lo mínimo que hay que facturar y la calculadora HH.',
      permisos: ['gastos.aprobar', 'configuracion.gestionar', 'cotizaciones.aprobar', 'hh.ver', 'hh.configurar'] },
  ] },
  { grupo: '', items: [
    { href: '/configuracion', label: 'Configuración', icono: Settings, ayuda: 'Precios, plantillas, datos de la empresa, usuarios y permisos.', permisos: PERMISOS_CONFIGURACION, tambien: OPCIONES_CONFIG.map(o => o.href) },
  ] },
];

/** Lo que se puede crear desde cualquier pantalla. Los principales salen en el botón «Crear»; todos, en el buscador. */
export interface Accion { titulo: string; href: string; icono: LucideIcon; permisos: string[]; claves: string; principal?: boolean }
export const CREAR: Accion[] = [
  { titulo: 'Cotización', href: '/cotizador', icono: FileText, permisos: ['cotizaciones.crear'], claves: 'cotizar presupuesto nueva', principal: true },
  { titulo: 'Informe de servicio', href: '/informes?nuevo=1', icono: ClipboardList, permisos: ['informes.crear'], claves: 'terreno visita cliente fotos reporte nuevo', principal: true },
  { titulo: 'Solicitud', href: '/solicitudes?nueva=1', icono: Inbox, permisos: ['solicitudes.crear'], claves: 'requerimiento pedido lead nueva', principal: true },
  { titulo: 'Visita', href: '/agenda?nueva=1', icono: CalendarDays, permisos: ['agenda.gestionar'], claves: 'cita agenda terreno agendar nueva', principal: true },
  { titulo: 'Abono de un cliente', href: '/facturacion?abono=1', icono: HandCoins, permisos: ['facturacion.gestionar'], claves: 'pago cobro transferencia registrar anticipo', principal: true },
  { titulo: 'Gasto', href: '/gastos?nuevo=1', icono: Receipt, permisos: ['gastos.crear'], claves: 'boleta rendicion rendir nuevo', principal: true },
  { titulo: 'Propuesta de visita técnica', href: '/cotizador/propuesta-visita', icono: MapPinned, permisos: ['cotizaciones.crear', 'cotizaciones.ver'], claves: 'enviar mandar evaluacion terreno valor precio whatsapp' },
  { titulo: 'Cliente', href: '/clientes?nuevo=1', icono: UserPlus, permisos: ['clientes.crear'], claves: 'empresa contacto nuevo' },
  { titulo: 'Pago de la empresa', href: '/finanzas?pagar=1', icono: Banknote, permisos: ['gastos.aprobar', 'configuracion.gestionar'], claves: 'sueldo bono previred impuesto f29 iva retiro gasto fijo pagar' },
  { titulo: 'Compra a proveedor', href: '/compras?nueva=1', icono: ShoppingCart, permisos: ['compras.gestionar'], claves: 'factura proveedor ingresar nueva' },
  { titulo: 'Tarea', href: '/tareas?nueva=1', icono: ListTodo, permisos: [], claves: 'pendiente recordatorio nueva' },
];

type Puede = (permisos: string[]) => boolean;
const visible = (o: Opcion, puede: Puede) => (!o.modulo || encendido(o.modulo)) && (!o.permisos || puede(o.permisos));

/** Los grupos con lo que esta persona puede abrir; un grupo sin nada no se muestra. */
export const visibles = (grupos: Grupo[], puede: Puede): Grupo[] =>
  grupos.map(g => ({ ...g, items: g.items.filter(o => visible(o, puede)) })).filter(g => g.items.length > 0);

const dentro = (pathname: string, ruta: string) => pathname === ruta || pathname.startsWith(ruta + '/');

/** Dónde se está: la opción del menú, su grupo y, si es una ficha de Configuración, cuál. Gana la dirección más larga. */
export interface Ubicacion { grupo: string; opcion: Opcion; ficha: Opcion | null }
export function ubicacionDe(pathname: string): Ubicacion | null {
  let mejor: { largo: number; grupo: string; opcion: Opcion } | null = null;
  for (const g of MENU) for (const o of g.items) for (const ruta of [o.href, ...(o.tambien || [])]) {
    if (dentro(pathname, ruta) && (!mejor || ruta.length > mejor.largo)) mejor = { largo: ruta.length, grupo: g.grupo, opcion: o };
  }
  if (!mejor) return null;
  const ficha = mejor.opcion.href === '/configuracion' ? OPCIONES_CONFIG.find(o => dentro(pathname, o.href)) || null : null;
  return { grupo: mejor.grupo, opcion: mejor.opcion, ficha };
}

/** Barra de abajo del celular: Inicio, dos accesos (los primeros que la persona pueda abrir) y, al medio, «Crear». */
const ACCESOS = ['/agenda', '/trabajos', '/informes', '/cotizador/historial', '/solicitudes', '/gastos', '/facturacion', '/tareas'];
export function barraCelular(puede: Puede): Opcion[] {
  const todas = visibles(MENU, puede).flatMap(g => g.items);
  const accesos = ACCESOS.map(h => todas.find(o => o.href === h)).filter((o): o is Opcion => !!o).slice(0, 2);
  return [todas.find(o => o.href === '/inicio')!, ...accesos];
}
