'use client';

/**
 * El cotizador de TecApp, adaptado a InnVolt.
 *   Encabezado: N°, estado, revisión y los botones del estado (uno solo en rojo/amarillo).
 *   Izquierda: título, plantilla, bloques plegables (cliente, cotización, introducción,
 *   presentación), la valorización con sus partidas y las aclaraciones.
 *   Derecha: lo que paga el cliente, lo interno (con «Ver costos»), «Antes de enviar»
 *   y agregar partida.
 * Solo un Borrador se edita; el estado cambia solo con sus botones (lo exige la base).
 * Un borrador se puede editar entre varios a la vez (useEnVivo): por eso todo cambio parte de lo que hay
 * en ese momento (setD con función) y guardar suma lo mío a lo que otro haya guardado.
 */

import { fotosDeInforme, resumenInforme, type InformeLleno } from '@/services/informes';
import DesdeLevantamiento, { type TextosLevantamiento } from '@/components/cotizador/DesdeLevantamiento';
import ImportarPlanilla, { type TextosPlanilla } from '@/components/cotizador/ImportarPlanilla';
import { ChipTrabajo } from '@/components/trabajos/ChipEstado';
import { enlaceTrabajo } from '@/lib/enlaces';
import { BannerAprobacion, PedirAprobacion, aprobacionRequerida, revisarAprobacion } from '@/components/cotizador/AprobacionGerente';
import { faseAplicada, useFase } from '@/lib/fases';
import { correoAutomatico, enviarCorreo } from '@/lib/correo';
import PlanCobro from './PlanCobro';
import NumeroInput from '@/components/NumeroInput';
import { textoPlano, tituloCorto } from '@/lib/textoFormato';
import { gananciaDesdeUtilidad } from '@/lib/cotizador/utilidad';
import { aplicarUtilidadDelProyecto, conUtilidadDelProyecto, TIPOS_TRABAJO, utilidadesDelProyecto } from '@/lib/cotizador/margenes';
import UtilidadProyecto from './UtilidadProyecto';
import CuadroInterno from './CuadroInterno';
import PanelRentabilidad from './PanelRentabilidad';
import GenteDelProyecto from './GenteDelProyecto';
import VamosBien from './VamosBien';
import CotizacionRapida from './CotizacionRapida';
import { marcarPropias, rentabilidad } from '@/lib/cotizador/rentabilidad';
import { ajustarCostoHH, marcarDelEquipo, marcarExternas } from '@/lib/cotizador/gente';
import { vamosBien } from '@/lib/cotizador/vamosBien';
import { useCostosCotizar } from '@/hooks/useCostosCotizar';
import { useParametrosPago } from '@/hooks/useParametrosPago';
import { repartoTrabajo } from '@/lib/costosEmpresa';
import { lineaDeOperacion } from '@/lib/cotizador/rapida';
import EditorFormato from '@/components/EditorFormato';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAncho } from '@/hooks/useAncho';
import { useAltoLibre } from '@/hooks/useAltoLibre';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { pdf } from '@react-pdf/renderer';
import { saveAs } from 'file-saver';
import {
  ArrowRight, ChevronLeft, Copy, Eye, FileDown, History, Link2, Loader2, Plus, RotateCcw, Save, Search, Send, Sparkles, XCircle, ClipboardList, CheckCircle2, FileSpreadsheet, Zap, Gauge,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import FaltaSQL from '@/components/FaltaSQL';
import CotizarIAConversa, { type InformeEnChat, type VistaPrevia } from '@/components/cotizador/CotizarIAConversa';
import { informesServicio } from '@/services/informesServicio';
import { folioServicio, type InformeServicio } from '@/lib/informeServicio';
import { etiquetaInforme, fotosParaCotizar, introCotizacion, textoParaIA } from '@/lib/informeCotizacion';
import CotizacionPDF, { nombrePDF } from '@/components/pdf/CotizacionPDF';
import type { EmpresaInfo } from '@/types';
import TarjetaPartida, { type AccionesLinea } from './TarjetaPartida';
import { CATALOGO_PENDIENTE } from './BuscadorCatalogo';
import AsistenteReceta from './AsistenteReceta';
import EditorReceta from './EditorReceta';
import TrasladoModal from './TrasladoModal';
import ManoDeObraModal from './ManoDeObraModal';
import TrabajoHH from './TrabajoHH';
import { hojasExcel, materialesConsolidados } from '@/lib/cotizador/herramientas';
import ListadoMaterialesPDF from '@/components/pdf/ListadoMaterialesPDF';
import { descargarExcel } from '@/lib/excel';
import { proyectosService, folioProyecto, type Proyecto } from '@/services/fase5';
import { BloquePlegable, EstadoPill, MenuAcciones, opcionMenu, PedirMotivo, etiqueta } from './ui';
import { AprobarModal, HistorialModal, RechazarModal, RevisarYEnviar, type Canal } from './Modales';
import {
  IVA, PLAN_COBRO_BASE, QUE_VE, UNIDADES_ITEM, TITULO_VALORIZACION, datoEncabezadoVisible,
  type AjustesCot, type ArticuloCatalogo, type CargoPorcentaje, type CotizacionDoc, type EnvioCot, type Linea, type Moneda, type PartidaCot,
  type HitoCobro, type Plantilla, type Seccion, type TipoPartida,
} from '@/lib/cotizador/tipos';
import {
  aMoneda, calcular, cantidadLegible, cobrarMateriales, cobroDeMateriales, comoAjustada, comoSeCobra, formatMonto, precioDeLinea, lineaFuera, lineasDeArticulo, montoDeCargo, nuevoId, porcentaje, q, sinDescuentoGlobal,
} from '@/lib/cotizador/calculo';
import { revisar, llenarMensaje } from '@/lib/cotizador/revision';
import { aplicar, diferencias, juntar, type Cambio } from '@/lib/cotizador/enVivo';
import { useEnVivo } from '@/hooks/useEnVivo';
import { destellar, MarcasEnVivo, PersonasEnVivo } from './EnVivo';
import type { RecetaCompleta, Respuestas } from '@/lib/cotizador/recetas';
import { abrirVentana } from '@/lib/abrirVentana';
import {
  ajustesService, catalogoCotService, cotizadorService, descuentosMaxService, faltaFase4, plantillasCotService, recetasCotService,
} from '@/services/cotizador';
import { clientesService } from '@/services/clientes';
import { archivosOT, folioOT, informesService, otService, sucursalesService, type Contacto, type InformeOT, type Sucursal } from '@/services/operacion';
import { solicitudesService } from '@/services/solicitudes';
import { hhService } from '@/services/hh';
import { levantamientosService } from '@/services/levantamientos';
import { fotosService } from '@/services/fotos';
import { vendedoresService, firmaVendedor } from '@/services/vendedores';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import { marcarSinGuardar } from '@/hooks/useSinGuardar';
import { linkPublico } from '@/services/cotizaciones';
import { type CatalogoItem, type Cliente, type PartidaIAResuelta, type Vendedor } from '@/types';
import { fechaLocal, formatDate, sumarDias, borradorDesdeAnalisis, mejorMatchCatalogo } from '@/utils';
import { confirmar } from '@/components/Dialogos';

const VER_COSTOS = 'innvolt-cotizacion-ver-costos';
const folioDe = (n: number) => `IV-${String(n || 0).padStart(4, '0')}`;

type Bloque = 'cliente' | 'cotizacion' | 'descripcion' | 'presentacion' | 'aclaraciones';

function docVacio(): CotizacionDoc {
  return {
    id: '', folio: 0, estado: 'Borrador', revision: 0, titulo: '', cliente_id: null, items: [], partidas: [],
    moneda: 'CLP', que_ve_cliente: 'partidas', descripcion_general: '', aclaraciones: '', secciones: [],
    subtotal: 0, iva: 0, total: 0, created_at: new Date().toISOString(), valida_hasta_a_mano: false,
  };
}

/** Un informe de servicio, como lo recibe «Cotizar con IA» (fase 37). */
type InformeDelChat = InformeEnChat & { id: string; folio: number };
const informeParaChat = (i: InformeServicio, empezar: boolean): InformeDelChat =>
  ({ id: i.id, folio: i.folio, texto: textoParaIA(i), etiqueta: etiquetaInforme(i), empezar });

/** Como viene de la base → como se edita: los descuentos de antes pasan a cada línea. */
const paraEditar = (doc: CotizacionDoc): CotizacionDoc => ({
  ...doc, items: doc.estado === 'Borrador' ? sinDescuentoGlobal(doc.items, doc.descuento_global) : doc.items, descuento_global: 0,
  partidas: doc.partidas.map(p => ({ ...p, tipo: p.tipo || 'instalacion' })),
});

export default function EditorCotizacion({ id, clonarDe, clienteInicial, solicitudInicial, otInicial, visitaInicial, proyectoInicial, hhInicial, informeInicial, rapidaInicial }: {
  id: string | null; clonarDe?: string | null; clienteInicial?: string | null; solicitudInicial?: string | null; otInicial?: string | null; visitaInicial?: string | null; proyectoInicial?: string | null;
  /** Un anteproyecto de la Calculadora HH (hh_calculos.id): la cotización nace con sus trabajos. */
  hhInicial?: string | null;
  /** Fase 37: un informe de servicio. La cotización nace con lo que se encontró y «Cotizar con IA» lo lee. */
  informeInicial?: string | null;
  /** Fase 27b: abrir la cotización rápida apenas carga (desde el historial, «Nueva rápida»). */
  rapidaInicial?: boolean;
}) {
  const router = useRouter();
  const { perfil, puede } = usePermisos();
  const { success, error: toastError, warning } = useToast();
  // Fase 15: descuento o utilidad fuera de rango → aprobación del gerente antes de enviar.
  const fase15 = useFase(15);
  const autoriza = puede('cotizaciones.autorizar');
  const [pedirAprobacion, setPedirAprobacion] = useState<string | null>(null);
  const puedeEditar = puede('cotizaciones.crear');
  const puedeAprobar = puede('cotizaciones.aprobar');
  const puedeCostos = puede('cotizaciones.ver_costos') || puedeEditar;
  // Fase 17: el descuento máximo de quien cotiza (lo que lo pasa se marca en rojo y pide aprobación).
  const fase17 = useFase(17);
  const [descuentoMax, setDescuentoMax] = useState<number | null>(null);
  useEffect(() => {
    if (!fase17 || !perfil?.id || autoriza) { setDescuentoMax(null); return; }
    descuentosMaxService.de(perfil.id).then(setDescuentoMax).catch(() => setDescuentoMax(null));
  }, [fase17, perfil?.id, autoriza]);

  const [cargando, setCargando] = useState(true);
  const [falta, setFalta] = useState(false);
  const [cot, setCot] = useState<CotizacionDoc | null>(null);      // lo guardado
  const [d, setD] = useState<CotizacionDoc>(docVacio);             // lo que se edita
  const [base, setBase] = useState<CotizacionDoc>(d);              // lo guardado, como se edita: contra esto se sabe qué falta guardar
  const guardadas = useRef<Set<string>>(new Set());                // líneas ya guardadas: su precio quedó congelado
  const [guardando, setGuardando] = useState(false);

  const [catalogo, setCatalogo] = useState<ArticuloCatalogo[]>([]);
  const [recetas, setRecetas] = useState<RecetaCompleta[]>([]);
  const [plantillas, setPlantillas] = useState<Plantilla[]>([]);
  const [ajustes, setAjustes] = useState<AjustesCot | null>(null);
  const [empresas, setEmpresas] = useState<EmpresaInfo[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [sitios, setSitios] = useState<Sucursal[]>([]);
  const [contactos, setContactos] = useState<Contacto[]>([]);
  const [equipo, setEquipo] = useState<Record<string, Vendedor>>({});
  const [envios, setEnvios] = useState<EnvioCot[]>([]);
  const [buscaCliente, setBuscaCliente] = useState('');
  const [verCostos, setVerCostos] = useState(false);
  // El resumen va al lado cuando el editor (no la pantalla) tiene espacio: cuenta el menú abierto o cerrado.
  const [medirEditor, anchoEditor] = useAncho();
  const resumenAlLado = anchoEditor >= 1000;
  // Al lado, el resumen se desplaza aparte del editor: cabe entero en lo que se ve, bajo la barra superior.
  const medirResumen = useAltoLibre(resumenAlLado);
  // Fase 27: tipo de trabajo y utilidad del proyecto (propuesta: la del último trabajo con el cliente).
  const fase27 = useFase(27);
  const fase47 = useFase(47);
  const [origenUtilidad, setOrigenUtilidad] = useState<string | null>(null);
  // Fase 27b: «Nueva rápida» desde el historial abre la cotización rápida una vez.
  const rapidaAbierta = useRef(false);
  // Lo de «Mano de obra y costos»: el equipo con lo que vale su hora, los gastos de terreno y el modelo.
  const costos = useCostosCotizar();
  const pagos = useParametrosPago();
  const [abierto, setAbierto] = useState<Record<Bloque, boolean>>({ cliente: true, cotizacion: false, descripcion: true, presentacion: false, aclaraciones: false });

  const [modal, setModal] = useState<null | 'revisar' | 'reenviar' | 'aprobar' | 'rechazar' | 'historial' | 'volver' | 'anular' | 'ia' | 'levantamiento' | 'planilla' | 'rapida' | 'vamos'>(null);
  // El informe de donde se cotiza (fase 37): «Cotizar con IA» parte con él.
  const [desdeInforme, setDesdeInforme] = useState<InformeDelChat | null>(null);
  const [asistente, setAsistente] = useState<{ receta: RecetaCompleta; partidaId: string } | null>(null);
  // Receta nueva armada desde una partida (para usarla solo aquí o guardarla en la biblioteca).
  const [recetaNuevaPara, setRecetaNuevaPara] = useState<string | null>(null);
  const recordadas = useRef<Map<string, Respuestas>>(new Map());
  const [recetaAgregada, setRecetaAgregada] = useState<{ partidaId: string; nombre: string; cuantas: number; ids: string[] } | null>(null);
  const [recienCreada, setRecienCreada] = useState<string | null>(null);
  const [deshacerPlantilla, setDeshacerPlantilla] = useState<{ texto: string; antes: Partial<CotizacionDoc> } | null>(null);
  const [cambioMoneda, setCambioMoneda] = useState<Moneda | null>(null);
  const [trayendoUF, setTrayendoUF] = useState(false);
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [trasladoPara, setTrasladoPara] = useState<string | null>(null);
  const [manoObraPara, setManoObraPara] = useState<string | null>(null);
  const [trabajoHHPara, setTrabajoHHPara] = useState<string | null>(null);
  useEffect(() => { proyectosService.listar().then(setProyectos).catch(() => setProyectos([])); }, []);

  const editable = puedeEditar && d.estado === 'Borrador';
  const sucio = useMemo(() => editable && diferencias(base, d).length > 0, [editable, base, d]);
  const set = useCallback((patch: Partial<CotizacionDoc>) => setD(x => ({ ...x, ...patch })), []);
  /** Lo de este momento, para lo que sigue después de esperar a la base. */
  const actual = useRef({ cot, d, base, sucio });
  useLayoutEffect(() => { actual.current = { cot, d, base, sucio }; });

  useEffect(() => { try { setVerCostos(localStorage.getItem(VER_COSTOS) === '1'); } catch { /* sin almacenamiento */ } }, []);
  useEffect(() => { marcarSinGuardar(sucio); return () => marcarSinGuardar(false); }, [sucio]);
  useEffect(() => {
    if (!sucio) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [sucio]);

  const catMap = useMemo(() => new Map(catalogo.map(a => [a.id, a])), [catalogo]);
  const calc = useMemo(() => calcular(d.items, d.partidas, d.moneda, d.valor_uf), [d.items, d.partidas, d.moneda, d.valor_uf]);
  const cobro = useMemo(() => cobroDeMateriales(d.items, d.moneda), [d.items, d.moneda]);
  const cliente = useMemo(() => clientes.find(c => c.id === d.cliente_id) || d.clientes || null, [clientes, d.cliente_id, d.clientes]);
  const empresa = useMemo(() => empresas.find(e => e.id === d.empresa_id) || empresas.find(e => e.id === perfil?.empresa_id) || empresas[0] || null,
    [empresas, d.empresa_id, perfil?.empresa_id]);
  // El responsable: quien la empezó, o el usuario que se elija; sus datos van en el PDF.
  const vendedor: Vendedor | null = useMemo(() => {
    const vid = d.vendedor_id || perfil?.id;
    return (vid && equipo[vid]) || null;
  }, [d.vendedor_id, perfil?.id, equipo]);
  const usuarios = useMemo(() => Object.values(equipo)
    .filter(u => u.activo !== false || u.id === vendedor?.id)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')), [equipo, vendedor?.id]);
  const contacto = contactos.find(c => c.id === d.contacto_id) || null;
  const sucursal = sitios.find(s => s.id === d.sucursal_id) || null;
  const hoy = fechaLocal();
  const vencida = d.estado === 'Enviada' && !!d.valida_hasta && d.valida_hasta < hoy;
  const diasDeSiempre = ajustes?.dias_validez || 15;

  // ── Carga ──
  const cargarDoc = useCallback(async (cid: string) => {
    const doc = await cotizadorService.get(cid);
    if (!doc) { toastError('No existe esa cotización o no tienes acceso.'); return null; }
    const limpio = paraEditar(doc);
    const antes = actual.current.base;
    doc.items.forEach(l => guardadas.current.add(l.id));
    // Lo que estaba sin guardar se conserva, mientras siga en borrador.
    setD(x => (x.id === limpio.id && x.estado === 'Borrador' && limpio.estado === 'Borrador' ? juntar(antes, x, limpio) : limpio));
    setCot(doc); setBase(limpio);
    cotizadorService.envios(cid).then(setEnvios).catch(() => setEnvios([]));
    return limpio;
  }, [toastError]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const [aj, cat, rec, pls, emp, cls, eq] = await Promise.all([
          ajustesService.get(), catalogoCotService.todos(), recetasCotService.listar(), plantillasCotService.listar(),
          supabase.from('empresas').select('*').order('nombre').then(r => (r.data || []) as EmpresaInfo[]),
          clientesService.getAll(), vendedoresService.mapa(),
        ]);
        if (!vivo) return;
        setAjustes(aj); setCatalogo(cat); setRecetas(rec); setPlantillas(pls); setEmpresas(emp); setClientes(cls); setEquipo(eq);
        if (clonarDe) {
          const nuevo = await cotizadorService.clonar(clonarDe);
          router.replace(`/cotizador?edit=${nuevo}`);
          return;
        }
        if (id) { await cargarDoc(id); return; }
        // Nueva: la plantilla de siempre trae los textos; parte con una partida de instalación vacía.
        const pl = pls.find(p => p.es_la_de_siempre) || null;
        const pid = nuevoId();
        const nuevo: CotizacionDoc = {
          ...docVacio(),
          empresa_id: emp.find(e => e.id === perfil?.empresa_id)?.id || emp[0]?.id || null,
          plantilla_id: pl?.id || null, plantilla_version: pl?.version || null,
          descripcion_general: pl?.descripcion || '',
          // Las aclaraciones y garantías son las mismas para todas: las de los ajustes.
          aclaraciones: aj.aclaraciones || '',
          que_ve_cliente: pl?.que_ve_cliente || 'partidas',
          titulo_valorizacion: pl?.titulo_valorizacion || null,
          secciones: aj.usa_presentacion ? (pl?.secciones || []) : [],
          dias_validez: aj.dias_validez,
          valida_hasta: sumarDias(fechaLocal(), aj.dias_validez),
          plan_cobro: (pl?.plan_cobro && pl.plan_cobro.length ? pl.plan_cobro : aj.plan_cobro) ? (pl?.plan_cobro && pl.plan_cobro.length ? pl.plan_cobro : aj.plan_cobro!).map(h => ({ ...h })) : null,
          partidas: [{ id: pid, nombre: '', cantidad: 1, unidad: 'global', tipo: 'instalacion' }],
          cliente_id: clienteInicial || null,
          proyecto_id: proyectoInicial || null,
        };
        if (otInicial) {
          // Cotizar desde una OT (la visita técnica): el cliente, el lugar, lo que vio el técnico y sus fotos.
          const [o, infs] = await Promise.all([otService.get(otInicial).catch(() => null), informesService.deOT(otInicial).catch(() => [] as InformeOT[])]);
          if (o) {
            const ultimo = [...infs].reverse().find(x => x.falla_observada || x.trabajos || x.pendiente);
            const partes = [`Según la visita técnica ${folioOT(o.folio)}${ultimo?.fecha ? ` del ${formatDate(ultimo.fecha)}` : ''}${o.direccion ? `, en ${o.direccion}` : ''}.`];
            if (ultimo?.falla_observada?.trim()) partes.push(`**Lo que encontramos:**\n${ultimo.falla_observada.trim()}`);
            if (ultimo?.pendiente?.trim()) partes.push(`**Lo que proponemos:**\n${ultimo.pendiente.trim()}`);
            Object.assign(nuevo, {
              ot_id: o.id, cliente_id: o.cliente_id || nuevo.cliente_id, sucursal_id: o.sucursal_id || null, solicitud_id: o.solicitud_id || null,
              proyecto_id: o.proyecto_id || nuevo.proyecto_id, incluir_fotos: infs.some(x => x.fotos.length > 0),
              descripcion_general: partes.join('\n\n'), titulo: tituloCorto(o.titulo),
            });
          }
        }
        if (solicitudInicial) {
          const sol = await solicitudesService.getById(solicitudInicial).catch(() => null);
          if (sol) {
            nuevo.solicitud_id = sol.id;
            nuevo.cliente_id = sol.cliente_id || nuevo.cliente_id;
            nuevo.titulo = tituloCorto(sol.analisis_ia?.necesidades?.[0]?.titulo || sol.descripcion);
            const an = sol.analisis_ia;
            if (an?.items_sugeridos?.length) {
              const borr = borradorDesdeAnalisis(an, cat.map(a => ({ ...a, codigo: a.codigo || undefined, familia: a.familia || undefined, proveedor: a.proveedor || undefined }) as unknown as CatalogoItem), an.necesidades?.[0]?.titulo || 'Propuesta técnica');
              const conv = convertirIA(borr, cat, 'CLP', null);
              nuevo.partidas = conv.partidas; nuevo.items = conv.items;
              if (an.resumen) nuevo.descripcion_general = an.resumen;
            }
          }
        }
        if (hhInicial) {
          // Desde un anteproyecto de la Calculadora HH: sus trabajos (con su costo real), los materiales,
          // la operación y la gestión de proyecto. El cliente se elige aquí (en el cálculo es texto libre).
          try {
            const desde = await hhService.paraCotizar(hhInicial);
            Object.assign(nuevo, { titulo: desde.titulo, descripcion_general: desde.descripcion_general, partidas: desde.partidas, items: desde.items });
            if (desde.cliente && !nuevo.cliente_id) setBuscaCliente(desde.cliente);
          } catch (e) { toastError('No se pudo traer el anteproyecto: ' + (e instanceof Error ? e.message : '')); }
        }
        let abrirIA = false;
        if (informeInicial) {
          // Desde un informe de servicio (fase 37): el cliente, lo que se encontró y lo que se propone;
          // y se abre «Cotizar con IA», que lee el informe y pregunta lo que falta para el precio.
          const inf = await informesServicio.leer(informeInicial).catch(() => null);
          if (inf) {
            const enlazar = await faseAplicada(37);
            // La solicitud de donde salió el informe (o su visita) también queda cotizada.
            const visitaDe = inf.agendamiento_id && !inf.solicitud_id ? (await supabase.from('agendamientos').select('solicitud_id').eq('id', inf.agendamiento_id).maybeSingle()).data : null;
            Object.assign(nuevo, {
              cliente_id: nuevo.cliente_id || inf.cliente_id, titulo: nuevo.titulo || tituloCorto(inf.titulo),
              descripcion_general: introCotizacion(inf),
              solicitud_id: nuevo.solicitud_id || inf.solicitud_id || visitaDe?.solicitud_id || null,
              ...(enlazar ? { informe_id: inf.id, incluir_fotos: fotosParaCotizar(inf).length > 0 } : {}),
            });
            if (!nuevo.cliente_id && inf.cliente_nombre.trim()) setBuscaCliente(inf.cliente_nombre.trim());
            setDesdeInforme(informeParaChat(inf, true));
            abrirIA = true;
          } else toastError('No se pudo abrir el informe: revisa que exista y que tengas acceso a él.');
        }
        // La visita (agenda): la pedida, o la última realizada de la solicitud. Lo que se vio va a la
        // introducción y sus fotos, al PDF.
        let visita: { id: string; fecha: string; direccion: string | null; titulo: string; cliente_id: string | null; notas_visita?: string | null; fotos?: { path: string }[]; informe?: InformeLleno | null } | null = null;
        if (visitaInicial) {
          visita = (await supabase.from('agendamientos').select('*').eq('id', visitaInicial).maybeSingle()).data;
        } else if (solicitudInicial) {
          visita = (await supabase.from('agendamientos').select('*').eq('solicitud_id', solicitudInicial).eq('estado', 'Realizada')
            .order('fecha', { ascending: false }).limit(1).maybeSingle()).data;
        }
        if (visita && ('notas_visita' in visita || 'fotos' in visita)) {
          const partes = [`Según la visita técnica del ${formatDate(visita.fecha)}${visita.direccion ? `, en ${visita.direccion}` : ''}.`];
          // Fase 9: todos los informes de la visita (si aún no está, el único de la fase 8).
          const { data: infs, error: eInf } = await supabase.from('informes_visita').select('*').eq('agendamiento_id', visita.id).order('folio');
          const informes = ((eInf ? [visita.informe] : infs) || []).filter(Boolean) as InformeLleno[];
          const respuestas = informes.map(i => resumenInforme(i)).filter(Boolean).join('\n');
          if (respuestas || visita.notas_visita?.trim()) partes.push(['**Lo que vimos:**', respuestas, visita.notas_visita?.trim()].filter(Boolean).join('\n'));
          Object.assign(nuevo, {
            agendamiento_id: visita.id, cliente_id: nuevo.cliente_id || visita.cliente_id, incluir_fotos: (visita.fotos || []).length > 0,
            descripcion_general: nuevo.descripcion_general?.trim() ? `${partes.join('\n\n')}\n\n${nuevo.descripcion_general}` : partes.join('\n\n'),
            titulo: nuevo.titulo || tituloCorto(visita.titulo),
          });
        }
        setD(nuevo); setBase({ ...nuevo, partidas: [] });
        if (abrirIA) setModal('ia');
      } catch (e) {
        if (faltaFase4(e)) setFalta(true); else toastError('No se pudo abrir el cotizador: ' + (e instanceof Error ? e.message : ''));
      } finally { if (vivo) setCargando(false); }
    })();
    return () => { vivo = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, clonarDe]);

  // Si se fue a crear algo a la biblioteca (otra pestaña), al volver se trae el catálogo al día.
  useEffect(() => {
    let pendiente = false;
    const marcar = () => { pendiente = true; };
    const volver = () => {
      if (!pendiente || document.visibilityState !== 'visible') return;
      pendiente = false;
      catalogoCotService.todos().then(setCatalogo).catch(() => warning('No se pudo cargar la biblioteca de precios: el buscador de productos queda vacío. Recarga la página para intentarlo de nuevo.'));
    };
    window.addEventListener(CATALOGO_PENDIENTE, marcar);
    window.addEventListener('focus', volver);
    document.addEventListener('visibilitychange', volver);
    return () => { window.removeEventListener(CATALOGO_PENDIENTE, marcar); window.removeEventListener('focus', volver); document.removeEventListener('visibilitychange', volver); };
  }, [warning]);

  // Sucursales y contactos del cliente. Al elegir un cliente (o en una cotización nueva) se
  // propone su contacto principal (o el único que tiene); se puede cambiar o dejar sin contacto.
  const proponerContacto = useRef(false);
  useEffect(() => {
    setSitios([]); setContactos([]);
    const cid = d.cliente_id;
    if (!cid) return;
    sucursalesService.deCliente(cid).then(r => {
      setSitios(r.sucursales); setContactos(r.contactos);
      const proponer = proponerContacto.current || !d.id;
      proponerContacto.current = false;
      if (!proponer || !editable) return;
      const activos = r.contactos.filter(c => c.activo !== false);
      const elegido = activos.find(c => c.principal) || (activos.length === 1 ? activos[0] : null);
      if (elegido) setD(x => (x.contacto_id || x.cliente_id !== cid ? x : { ...x, contacto_id: elegido.id }));
    }).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.cliente_id]);

  // ── Entre varios (fase 43) ──
  const nombrePropio = perfil ? equipo[perfil.id]?.nombre || perfil.nombre || 'Alguien del equipo' : '';
  const yoVivo = useMemo(() => (perfil?.id && nombrePropio ? { id: perfil.id, nombre: nombrePropio } : null), [perfil?.id, nombrePropio]);
  const vivo = useEnVivo({
    id: cot?.id ?? null, usuario: yoVivo, escribe: puedeEditar || puedeAprobar, edita: editable, doc: d, guardado: base,
    onCambios: (cambios: Cambio[]) => { setD(x => aplicar(x, cambios)); destellar(cambios); },
    onGuardada: async (quien, alDia) => {
      const mia = actual.current.cot;
      const doc = mia && await cotizadorService.get(mia.id).catch(() => null);
      if (!doc || (actual.current.cot?.updated_at || '') >= (doc.updated_at || '')) return;
      const deLaBase = paraEditar(doc);
      if (doc.estado !== actual.current.d.estado) {
        // Lo que cambié y no quedó en lo guardado (muchas veces ya lo guardó el otro).
        const perdido = diferencias(deLaBase, juntar(actual.current.base, actual.current.d, deLaBase)).length > 0;
        await cargarDoc(doc.id);
        warning(`${quien || 'Alguien'} la dejó en «${doc.estado}».${perdido ? ' Lo último que cambiaste no alcanzó a guardarse.' : ''}`);
        return;
      }
      doc.items.forEach(l => guardadas.current.add(l.id));
      alDia(deLaBase);
      setCot(doc); setBase(deLaBase);
    },
  });
  /** Cambió de estado (o se pidió su aprobación): se vuelve a leer, y los demás también. */
  const recargarParaTodos = async () => {
    const visto = vivo.marca();
    const doc = cot && await cargarDoc(cot.id);
    vivo.avisarGuardada(visto);
    return doc;
  };
  const invitar = async (uid: string, nombre: string) => {
    if (!cot) return;
    try { await cotizadorService.invitar(cot.id, uid); success(`Le llegó el aviso a ${nombre}`); }
    catch (e) { toastError('No se pudo invitar: ' + (e instanceof Error ? e.message : '')); }
  };

  // ── Líneas y partidas ──
  const setItems = useCallback((f: (items: Linea[]) => Linea[]) => setD(x => ({ ...x, items: f(x.items) })), []);
  const setPartidas = useCallback((f: (p: PartidaCot[]) => PartidaCot[]) => setD(x => ({ ...x, partidas: f(x.partidas) })), []);

  // InnVolt no trabaja con imprevistos, solo con la utilidad: un borrador nunca los lleva. Los que
  // traiga uno de antes (o una plantilla, una copia o una planilla) se quitan aquí, y se avisa.
  // Lo enviado o aprobado no se toca: conserva los precios que vio el cliente.
  useEffect(() => {
    if (!editable) return;
    const n = d.items.filter(l => (Number(l.imprevistos) || 0) !== 0).length;
    if (!n) return;
    setItems(items => items.map(l => ((Number(l.imprevistos) || 0) !== 0 ? { ...l, imprevistos: 0 } : l)));
    warning(`Se quitaron los imprevistos de ${n} línea${n === 1 ? '' : 's'}: el precio sale solo del costo y la utilidad. Revisa los totales.`);
  }, [editable, d.items, setItems, warning]);

  const agregarPartida = (tipo: TipoPartida, despuesDe?: string | null) => {
    const p: PartidaCot = { id: nuevoId(), nombre: tipo === 'cargo' ? 'Cargo operacional' : '', cantidad: 1, unidad: 'global', tipo };
    setPartidas(ps => {
      const i = despuesDe ? ps.findIndex(x => x.id === despuesDe) : -1;
      return i < 0 ? [...ps, p] : [...ps.slice(0, i + 1), p, ...ps.slice(i + 1)];
    });
    setRecienCreada(p.id);
    setTimeout(() => document.getElementById(`cot-partida-${p.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
  };

  const cambiarTipo = async (pid: string, tipo: TipoPartida) => {
    const suyas = d.items.filter(l => l.partidaId === pid);
    const antes = d.partidas.find(p => p.id === pid)?.tipo || 'instalacion';
    // De cargo a otra cosa (o al revés) solo con la partida vacía: sus líneas son de otra clase.
    if ((tipo === 'cargo' || antes === 'cargo') && suyas.length) { warning('Para cambiar ese tipo, la partida tiene que estar vacía.'); return; }
    if (tipo === 'cargo' || antes === 'cargo') {
      setPartidas(ps => ps.map(p => (p.id !== pid ? p : { ...p, tipo,
        ...(tipo === 'cargo' && !p.nombre?.trim() ? { nombre: 'Cargo operacional' } : antes === 'cargo' && p.nombre === 'Cargo operacional' ? { nombre: '' } : {}) })));
      return;
    }
    if (tipo === 'venta') {
      const ligadas = suyas.filter(l => l.ligadoA);
      if (ligadas.length && !(await confirmar(`Pasar a venta quita la mano de obra ligada a los productos (${ligadas.length} línea${ligadas.length === 1 ? '' : 's'}). ¿Seguir?`))) return;
      setItems(items => items.filter(l => !(l.partidaId === pid && l.ligadoA)));
    } else {
      // Instalación: cada producto del catálogo vuelve a traer su mano de obra.
      const nuevas: Linea[] = [];
      for (const l of suyas) {
        if (l.ligadoA || l.categoria !== 'material' || !l.itemId) continue;
        if (suyas.some(x => x.ligadoA === l.id)) continue;
        const a = catMap.get(l.itemId);
        if (!a?.mano_obra_id) continue;
        const sus = lineasDeArticulo(a, Number(l.cantidad) || 1, { id: pid, tipo: 'instalacion' }, catMap, d.moneda, d.valor_uf);
        if (sus[1]) nuevas.push({ ...sus[1], ligadoA: l.id });
      }
      setItems(items => {
        const out: Linea[] = [];
        for (const l of items) { out.push(l); out.push(...nuevas.filter(n => n.ligadoA === l.id)); }
        return out;
      });
    }
    setPartidas(ps => ps.map(p => (p.id === pid ? { ...p, tipo } : p)));
  };

  /** Un cargo operacional (traslado, logística…): se cobra tal cual (costo = precio, sin utilidad ni descuento). */
  const agregarCargo = (pid: string, descripcion: string, cargo?: CargoPorcentaje | null) => {
    if (d.moneda === 'UF' && !(Number(d.valor_uf) > 0)) { warning('Está en UF: escribe el valor de la UF antes de agregar.'); return; }
    const monto = cargo ? montoDeCargo(cargo, d.items, d.partidas, calc) ?? 0 : 0;
    const l: Linea = {
      id: nuevoId(), partidaId: pid, descripcion, categoria: 'operacion', unidad: 'global', cantidad: 1, costo: monto,
      imprevistos: 0, margen: 0, precio: 0, iva: IVA, descuento: 0, fuera: true, ganancia: 0, cargo: cargo || null,
    };
    agregarLineas(pid, [l]);
    // Sin % el monto se escribe a mano: el cursor va a ese campo.
    if (!cargo) setTimeout(() => document.querySelector<HTMLInputElement>(`#cot-partida-${pid} input[aria-label="Monto unitario del cargo (neto)"]:not(:disabled)`)?.focus(), 80);
  };

  // Los cargos calculados como % se ponen al día solos cuando cambia su base (solo en un borrador).
  useEffect(() => {
    if (!editable) return;
    const cargos = new Set(d.partidas.filter(p => p.tipo === 'cargo').map(p => p.id));
    const cambios = new Map<string, number>();
    for (const l of d.items) {
      if (!l.cargo || !cargos.has(l.partidaId || '')) continue;
      const m = montoDeCargo(l.cargo, d.items, d.partidas, calc);
      // Sin base (la partida ya no está): queda el monto de antes.
      if (m !== null && Math.abs(m - (Number(l.costo) || 0)) > 1e-6) cambios.set(l.id, m);
    }
    if (cambios.size) setItems(items => items.map(l => (cambios.has(l.id) ? { ...l, costo: cambios.get(l.id)!, cantidad: 1, ganancia: 0 } : l)));
  }, [calc, d.items, d.partidas, editable, setItems]);

  // Fase 27: la utilidad de este proyecto (la de la cotización o, si aún no tiene, la de Ajustes).
  const utilProyecto = utilidadesDelProyecto(d.utilidades, ajustes?.utilidad_por_tipo);
  const esCargoL = (l: Linea) => d.partidas.find(p => p.id === l.partidaId)?.tipo === 'cargo';
  useEffect(() => {
    if (rapidaInicial && editable && !rapidaAbierta.current && !d.items.length) { rapidaAbierta.current = true; setModal('rapida'); }
  }, [rapidaInicial, editable, d.items.length]);
  /** Al elegir el cliente de una cotización nueva: la utilidad del último trabajo con él. */
  const proponerUtilidad = async (clienteId: string) => {
    if (!fase27 || !editable || d.items.length || (d.utilidades && Object.keys(d.utilidades).length)) return;
    const u = await cotizadorService.utilidadesDeCliente(clienteId, d.id || null);
    if (u) { set({ utilidades: u }); setOrigenUtilidad('Del último trabajo con este cliente'); success('Utilidad del proyecto: la del último trabajo con este cliente'); }
  };
  const agregarLineas = (pid: string, nuevasSin: Linea[]) => {
    // Lo nuevo entra siempre sin imprevistos (venga de la biblioteca, de una receta o de una planilla):
    // el precio sale solo del costo y la utilidad (con utilidad 0 % se vende a su costo).
    const sinImprevistos = nuevasSin.map(l => ((l.imprevistos || 0) ? { ...l, imprevistos: 0 } : l));
    // Con la utilidad del proyecto, también lo del catálogo (un cargo operacional va tal cual).
    const conUtilidad = d.partidas.find(p => p.id === pid)?.tipo === 'cargo' ? sinImprevistos : conUtilidadDelProyecto(sinImprevistos, utilProyecto);
    setItems(items => {
      const nuevas = comoSeCobra(conUtilidad, items);
      // Al final de su partida (para que queden juntas en el orden del documento).
      let ultima = -1;
      items.forEach((l, i) => { if (l.partidaId === pid) ultima = i; });
      return ultima < 0 ? [...items, ...nuevas] : [...items.slice(0, ultima + 1), ...nuevas, ...items.slice(ultima + 1)];
    });
  };

  const lineaAcc: AccionesLinea = {
    cambiar: (lid, patch) => setItems(items => items.map(l => {
      if (l.id !== lid) return l;
      // Lo escrito en el buscador entra como material, con su utilidad. Si se le cambia el tipo, pasa
      // a la utilidad del tipo nuevo, salvo que ya se haya cambiado a mano.
      if (patch.categoria && patch.categoria !== l.categoria && l.fuera && !l.cargo && patch.ganancia === undefined
        && l.ganancia !== null && l.ganancia !== undefined
        && d.partidas.find(p => p.id === l.partidaId)?.tipo !== 'cargo'
        && Math.abs(l.ganancia - gananciaDesdeUtilidad(utilProyecto[l.categoria])) < 1e-6) {
        return { ...l, ...patch, ganancia: gananciaDesdeUtilidad(utilProyecto[patch.categoria]) };
      }
      return { ...l, ...patch };
    })),
    // Cambiar el costo o la ganancia de algo del catálogo: queda «ajustada» en esta cotización
    // (se calcula desde su costo y su ganancia) y la biblioteca no se toca. Parte de la ganancia
    // que hoy tiene, para que el precio no salte hasta que se cambie algo.
    ajustar: (lid, patch) => setItems(items => items.map(l => {
      if (l.id !== lid) return l;
      return { ...comoAjustada(l, d.moneda), ...patch };
    })),
    alCatalogo: lid => setItems(items => items.map(l => {
      const a = l.id === lid && l.itemId ? catMap.get(l.itemId) : undefined;
      if (!a || a.precio_venta === null) return l;
      return { ...l, fuera: false, ajustada: false, ganancia: null,
        costo: aMoneda(a.costo || 0, d.moneda, d.valor_uf, true), precio: aMoneda(a.precio_venta, d.moneda, d.valor_uf) };
    })),
    cantidad: (lid, v) => setItems(items => {
      const l = items.find(x => x.id === lid);
      if (!l) return items;
      if (l.ligadoA) return items.map(x => (x.id === lid ? { ...x, cantidad: v, cantidadAMano: true } : x));
      // La mano de obra que no se tocó sigue la cantidad de su producto.
      return items.map(x => (x.id === lid ? { ...x, cantidad: v }
        : x.ligadoA === lid && !x.cantidadAMano ? { ...x, cantidad: q(v * (x.porUnidad || 1), 0.001) } : x));
    }),
    quitar: lid => setItems(items => items.filter(l => l.id !== lid && l.ligadoA !== lid)),
    duplicar: lid => {
      const grupo = d.items.filter(x => x.id === lid || x.ligadoA === lid);
      if (!grupo.length) return;
      const ids = new Map(grupo.map(x => [x.id, nuevoId()]));
      // Como al duplicar una partida: si ya estaba guardada, la copia mantiene su precio.
      for (const x of grupo) if (guardadas.current.has(x.id)) guardadas.current.add(ids.get(x.id)!);
      const copias = grupo.map(x => ({ ...x, id: ids.get(x.id)!, ligadoA: x.ligadoA ? ids.get(x.ligadoA) ?? x.ligadoA : x.ligadoA }));
      setItems(items => {
        let fin = -1;
        items.forEach((x, i) => { if (x.id === lid || x.ligadoA === lid) fin = i; });
        return fin < 0 ? items : [...items.slice(0, fin + 1), ...copias, ...items.slice(fin + 1)];
      });
    },
    mover: (lid, dir) => setItems(items => {
      const l = items.find(x => x.id === lid)!;
      const grupo = (x: Linea) => x.id === lid || x.ligadoA === lid;
      const delGrupo = items.filter(grupo);
      const resto = items.filter(x => !grupo(x));
      const hermanas = resto.filter(x => x.partidaId === l.partidaId && !x.ligadoA);
      const idx = items.filter(x => x.partidaId === l.partidaId && !x.ligadoA).findIndex(x => x.id === lid);
      const destino = hermanas[idx + dir + (dir === 1 ? -1 : 0)];
      if (!destino) return items;
      const pos = resto.findIndex(x => x.id === destino.id);
      let corte = dir === -1 ? pos : pos + 1;
      if (dir === 1) while (corte < resto.length && resto[corte].ligadoA === destino.id) corte++;
      return [...resto.slice(0, corte), ...delGrupo, ...resto.slice(corte)];
    }),
    moverA: (lid, pid) => setItems(items => {
      const grupo = items.filter(x => x.id === lid || x.ligadoA === lid).map(x => ({ ...x, partidaId: pid }));
      const resto = items.filter(x => x.id !== lid && x.ligadoA !== lid);
      let ultima = -1;
      resto.forEach((x, i) => { if (x.partidaId === pid) ultima = i; });
      return ultima < 0 ? [...resto, ...grupo] : [...resto.slice(0, ultima + 1), ...grupo, ...resto.slice(ultima + 1)];
    }),
    religar: lid => setItems(items => {
      const l = items.find(x => x.id === lid);
      const prod = items.find(x => x.id === l?.ligadoA);
      return items.map(x => (x.id === lid && prod ? { ...x, cantidadAMano: false, cantidad: q((Number(prod.cantidad) || 0) * (x.porUnidad || 1), 0.001) } : x));
    }),
  };

  const agregarArticulo = (p: PartidaCot, a: ArticuloCatalogo, cantidad = 1) => {
    if (d.moneda === 'UF' && !(Number(d.valor_uf) > 0)) { warning('Está en UF: escribe el valor de la UF antes de agregar.'); return; }
    const n = cantidad > 0 ? cantidad : 1;
    // Si el producto ya está en la partida tal cual (sin cambios a mano), se suma a esa línea en
    // vez de repetirlo; su mano de obra ligada sigue la cantidad.
    const igual = (l: Linea) => l.partidaId === p.id && l.itemId === a.id && !l.ajustada && !l.ligadoA && l.descripcion === a.descripcion;
    const ya = d.items.find(igual);
    if (ya) {
      setItems(items => {
        const l = items.find(igual);
        if (!l) return items;
        const total = q((Number(l.cantidad) || 0) + n, 0.001);
        return items.map(x => (x.id === l.id ? { ...x, cantidad: total }
          : x.ligadoA === l.id && !x.cantidadAMano ? { ...x, cantidad: q(total * (x.porUnidad || 1), 0.001) } : x));
      });
      success(`${a.descripcion}: ya estaba en la partida, ahora son ${cantidadLegible(q((Number(ya.cantidad) || 0) + n, 0.001))}`);
      return;
    }
    agregarLineas(p.id, lineasDeArticulo(a, n, p, catMap, d.moneda, d.valor_uf));
  };

  /** Duplica una partida con sus líneas, justo debajo (las mismas líneas, con su precio de hoy en la cotización). */
  const duplicarPartida = (p: PartidaCot) => {
    const nueva = nuevoId();
    const propias = d.items.filter(l => l.partidaId === p.id);
    const ids = new Map(propias.map(l => [l.id, nuevoId()]));
    const copias = propias.map(l => ({ ...l, id: ids.get(l.id)!, partidaId: nueva, ligadoA: l.ligadoA ? ids.get(l.ligadoA) ?? l.ligadoA : l.ligadoA }));
    // Las ya guardadas mantienen su precio congelado en la copia (no toman el de la biblioteca hoy).
    for (const l of propias) if (guardadas.current.has(l.id)) guardadas.current.add(ids.get(l.id)!);
    setD(x => {
      const i = x.partidas.findIndex(y => y.id === p.id);
      const partidas = [...x.partidas];
      partidas.splice(i + 1, 0, { ...p, id: nueva, nombre: p.nombre ? `${p.nombre} (copia)` : '' });
      return { ...x, partidas, items: [...x.items, ...copias] };
    });
    setRecienCreada(nueva);
    success(`Partida duplicada con ${propias.length} línea${propias.length === 1 ? '' : 's'}: cámbiale el nombre`);
  };

  // ── IA → partidas (lo del catálogo con su precio; lo demás fuera del catálogo con su costo estimado) ──
  function convertirIA(partidasIA: PartidaIAResuelta[], cat: ArticuloCatalogo[], moneda: Moneda, valorUf: number | null | undefined) {
    const mapa = new Map(cat.map(a => [a.id, a]));
    const porCodigo = new Map(cat.filter(a => a.codigo).map(a => [String(a.codigo).toLowerCase(), a]));
    const partidas: PartidaCot[] = [];
    const items: Linea[] = [];
    for (const pIA of partidasIA) {
      const p: PartidaCot = { id: nuevoId(), nombre: pIA.nombre, descripcion: pIA.descripcion, cantidad: pIA.cantidad || 1, unidad: pIA.unidad || 'global', tipo: 'instalacion' };
      partidas.push(p);
      for (const c of pIA.componentes) {
        const a = (c.itemId && mapa.get(c.itemId)) || (c.codigo && porCodigo.get(c.codigo.toLowerCase())) ||
          (c.matched ? mejorMatchCatalogo(c.descripcion, c.categoria, cat.map(x => ({ ...x, familia: x.familia || undefined }))) : null);
        const art = a ? mapa.get(a.id) : null;
        if (art && art.precio_venta !== null) {
          // En una de instalación la mano de obra que la IA ya trae va suelta: no se duplica.
          items.push(...conUtilidadDelProyecto(lineasDeArticulo(art, c.cantidad ?? 1, { id: p.id, tipo: 'venta' }, mapa, moneda, valorUf), utilProyecto));
        } else {
          items.push({
            id: nuevoId(), partidaId: p.id, descripcion: c.descripcion, categoria: c.categoria, unidad: c.unidad || 'un',
            cantidad: c.cantidad ?? 1, costo: aMoneda(c.costo || 0, moneda, valorUf, true), imprevistos: 0, margen: 0, precio: 0,
            iva: IVA, descuento: 0, fuera: true,
            // La planilla importada puede traer su propia utilidad; si no, la de Ajustes.
            ganancia: c.utilidad !== undefined ? gananciaDesdeUtilidad(c.utilidad) : gananciaDesdeUtilidad(utilProyecto[c.categoria]),
          });
        }
      }
    }
    return { partidas, items };
  }

  const insertarIA = (partidasIA: PartidaIAResuelta[]) => {
    if (d.moneda === 'UF' && !(Number(d.valor_uf) > 0)) { warning('Está en UF: escribe el valor de la UF antes de insertar.'); return; }
    const conv = convertirIA(partidasIA, catalogo, d.moneda, d.valor_uf);
    setD(x => ({
      ...x,
      // Las partidas vacías que había (la inicial) se reemplazan.
      partidas: [...x.partidas.filter(p => x.items.some(l => l.partidaId === p.id) || p.nombre.trim()), ...conv.partidas],
      items: [...x.items, ...comoSeCobra(conv.items, x.items)],
    }));
    setModal(null);
    success(`${conv.partidas.length} partida${conv.partidas.length === 1 ? '' : 's'} de la IA. Revisa precios y cantidades.`);
  };

  // Cotizar con IA conversando: cómo quedaría la cotización (sin tocarla) y agregar lo aprobado.
  const previsualizarIA = useCallback((partidasIA: PartidaIAResuelta[]): VistaPrevia => {
    const conv = convertirIA(partidasIA, catalogo, d.moneda, d.valor_uf);
    const r = calcular(conv.items, conv.partidas, d.moneda, d.valor_uf);
    return { neto: r.totales.neto, iva: r.totales.iva, total: r.totales.total, porPartida: conv.partidas.map(p => r.partidas.get(p.id)?.neto || 0) };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- convertirIA se rehace en cada render; depende de lo que se lista
  }, [catalogo, d.moneda, d.valor_uf, ajustes]);
  /** «Cotizar con IA». Si la cotización salió de un informe, el chat ofrece partir con él. */
  const abrirIA = () => {
    setModal('ia');
    if (!d.informe_id || desdeInforme?.id === d.informe_id) return;
    informesServicio.leer(d.informe_id).then(i => { if (i) setDesdeInforme(informeParaChat(i, false)); }).catch(() => {});
  };
  // Al cerrar el chat, el informe ya no se lee solo al volver a abrirlo.
  const cerrarIA = () => { setModal(null); setDesdeInforme(x => x && { ...x, empezar: false }); };
  const insertarConversa = (partidasIA: PartidaIAResuelta[], supuestos: string[]) => {
    setDesdeInforme(x => x && { ...x, empezar: false });
    insertarIA(partidasIA);
    if (supuestos.length) {
      const bloque = `**Consideraciones:**\n${supuestos.map(s => `- ${s}`).join('\n')}`;
      setD(x => ({ ...x, descripcion_general: [x.descripcion_general?.trim(), bloque].filter(Boolean).join('\n\n') }));
    }
  };

  // Fase 11: lo aprobado en «Del levantamiento a la cotización».
  const insertarLevantamiento = (partidasIA: PartidaIAResuelta[], textos: TextosLevantamiento | null) => {
    if (partidasIA.length) insertarIA(partidasIA); else setModal(null);
    if (textos) {
      const bloques = ([['Condiciones de montaje', textos.montaje], ['Exclusiones', textos.exclusiones], ['Pendiente de confirmar', textos.pendientes]] as [string, string][])
        .filter(([, t]) => t.trim()).map(([k, t]) => `**${k}:**\n${t.trim()}`);
      if (bloques.length) setD(x => ({ ...x, descripcion_general: [x.descripcion_general?.trim(), ...bloques].filter(Boolean).join('\n\n') }));
    }
  };

  // Importar planilla: sus partidas y, si se eligió, su título y sus textos (alcance, exclusiones, plan).
  const insertarPlanilla = (partidasIA: PartidaIAResuelta[], textos: TextosPlanilla | null) => {
    insertarIA(partidasIA);
    if (textos) {
      setD(x => ({
        ...x,
        titulo: textos.titulo && (!x.titulo.trim() || x.titulo.trim() === 'Cotización') ? textos.titulo : x.titulo,
        descripcion_general: [x.descripcion_general?.trim(), textos.introduccion].filter(Boolean).join('\n\n'),
      }));
    }
  };

  // ── Guardar ──
  /** Lo del catálogo que todavía no se guardaba toma el precio de hoy (y queda congelado). */
  const conPrecioDeHoy = (x: CotizacionDoc): CotizacionDoc => ({ ...x, items: x.items.map(l => {
    if (!l.itemId || l.fuera || guardadas.current.has(l.id)) return l;
    const a = catMap.get(l.itemId);
    return a && a.precio_venta !== null ? { ...l, costo: aMoneda(a.costo || 0, x.moneda, x.valor_uf, true), precio: aMoneda(a.precio_venta, x.moneda, x.valor_uf) } : l;
  }) });
  const filaParaGuardar = (x: CotizacionDoc) => {
    const items = x.items.map(l => ({ ...l, precio: precioDeLinea(l, x.moneda) }));
    const r = calcular(items, x.partidas, x.moneda, x.valor_uf);
    return {
      titulo: x.titulo.trim() ? x.titulo : 'Cotización', cliente_id: x.cliente_id, sucursal_id: x.sucursal_id || null, contacto_id: x.contacto_id || null,
      empresa_id: x.empresa_id || empresa?.id || null, plantilla_id: x.plantilla_id || null, plantilla_version: x.plantilla_version || null,
      // Sin valor, la base pone a quien la crea.
      ...(x.vendedor_id || perfil?.id ? { vendedor_id: x.vendedor_id || perfil?.id } : {}),
      items, partidas: x.partidas, moneda: x.moneda, valor_uf: x.moneda === 'UF' ? x.valor_uf || null : null,
      fecha_valor_uf: x.moneda === 'UF' ? x.fecha_valor_uf || null : null,
      que_ve_cliente: x.que_ve_cliente, mostrar_detalle: x.que_ve_cliente === 'detalle', titulo_valorizacion: x.titulo_valorizacion || null,
      descripcion_general: x.descripcion_general, aclaraciones: x.aclaraciones, condiciones_servicio: x.aclaraciones, condiciones_comerciales: '',
      secciones: x.secciones, valida_hasta: x.valida_hasta, valida_hasta_a_mano: !!x.valida_hasta_a_mano, dias_validez: x.dias_validez || diasDeSiempre,
      subtotal: r.totales.neto, iva: r.totales.iva, total: r.totales.total, total_clp: r.totales.totalClp, descuento_global: 0,
      costo_directo: r.internos.costoConImprevistos, utilidad: r.internos.utilidad,
      solicitud_id: x.solicitud_id || null, levantamiento_id: x.levantamiento_id || null, incluir_fotos: !!x.incluir_fotos,
      ...(x.ot_id ? { ot_id: x.ot_id } : {}),
      ...(x.agendamiento_id ? { agendamiento_id: x.agendamiento_id } : {}),
      ...(x.informe_id ? { informe_id: x.informe_id } : {}),
      ...(ajustes && 'plan_cobro' in ajustes ? { plan_cobro: x.plan_cobro ?? ajustes.plan_cobro ?? null } : {}),
      // Fase 27: la utilidad del proyecto queda guardada en la cotización (no cambia si después cambian los Ajustes).
      ...(fase27 ? { utilidades: x.utilidades ?? utilidadesDelProyecto(null, ajustes?.utilidad_por_tipo), tipo_trabajo: x.tipo_trabajo || null } : {}),
      ...(fase47 ? { gente: x.gente || null } : {}),
      ...(proyectos.length || x.proyecto_id ? { proyecto_id: x.proyecto_id || null } : {}),
    };
  };

  /**
   * Guarda lo que hay en la pantalla. Si otro guardó entre medio (en vivo o no), a lo suyo se le suma lo mío.
   * Lo que se escriba mientras tanto sigue ahí, sin guardar.
   */
  const subir = async (): Promise<CotizacionDoc> => {
    const visto = vivo.marca();
    const { cot: leida, d: vista, base: antes } = actual.current;
    const mia = conPrecioDeHoy(vista);
    let queda = mia, previa = leida!;
    for (let intento = 0; intento < 5; intento++) {
      const guardada = await cotizadorService.guardar(previa.id, filaParaGuardar(queda), previa.updated_at);
      if (guardada) {
        guardada.items.forEach(l => guardadas.current.add(l.id));
        setD(x => juntar(vista, x, queda)); setBase(queda); setCot(guardada);
        vivo.avisarGuardada(visto);
        return paraEditar(guardada);
      }
      const otra = await cotizadorService.get(previa.id);
      if (!otra) throw new Error('ya no existe, o no tienes acceso a ella.');
      if (otra.updated_at === previa.updated_at) throw new Error('no tienes permiso para cambiarla.');
      if (otra.estado !== 'Borrador') { await cargarDoc(otra.id); throw new Error(`otra persona la dejó en «${otra.estado}», y así ya no se edita.`); }
      otra.items.forEach(l => guardadas.current.add(l.id));
      queda = juntar(antes, mia, paraEditar(otra));
      previa = otra;
    }
    throw new Error('otra persona está guardando al mismo tiempo. Prueba de nuevo.');
  };

  const guardar = async (silencioso = false): Promise<CotizacionDoc | null> => {
    if (!d.titulo.trim()) { toastError('Ponle un título a la cotización: sin él no se puede guardar.'); document.getElementById('cot-titulo')?.focus(); return null; }
    if (!d.cliente_id) { toastError('Elige el cliente: sin él no se puede guardar.'); setAbierto(a => ({ ...a, cliente: true })); return null; }
    setGuardando(true);
    try {
      if (cot?.id) {
        const guardada = await subir();
        if (!silencioso) success('Cotización guardada');
        return guardada;
      }
      const creada = await cotizadorService.crear(filaParaGuardar(conPrecioDeHoy(d)));
      if (d.solicitud_id) {
        solicitudesService.getById(d.solicitud_id).then(sol => sol && solicitudesService.vincularCotizacion(sol.id, creada.id, creada.folio, sol.historial)).catch(() => {});
      }
      if (!silencioso) success(`Cotización ${folioDe(creada.folio)} creada`);
      marcarSinGuardar(false);
      router.replace(`/cotizador?edit=${creada.id}`);
      return creada;
    } catch (e) {
      toastError('No se pudo guardar: ' + (e instanceof Error ? e.message : ''));
      return null;
    } finally { setGuardando(false); }
  };
  const porGuardar = editable && (sucio || !cot);

  // Se guarda solo a los 20 segundos sin cambios, o al minuto si no paran (entre varios, siempre hay alguien
  // escribiendo). Entre varios guarda uno: los demás esperan su turno y, al enterarse, ya no les hace falta.
  const [autoguardado, setAutoguardado] = useState<Date | null>(null);
  const sinGuardarDesde = useRef(0);
  useEffect(() => {
    if (!sucio) { sinGuardarDesde.current = 0; return; }
    if (!cot?.id || guardando || !d.titulo.trim() || !d.cliente_id) return;
    sinGuardarDesde.current ||= Date.now();
    const espera = Math.max(1_000, Math.min(20_000, sinGuardarDesde.current + 60_000 - Date.now())) + vivo.turno * 5_000;
    const t = setTimeout(() => {
      sinGuardarDesde.current = 0;
      subir().then(() => setAutoguardado(new Date())).catch(() => { /* si falla, queda «Guardar cambios» como siempre */ });
    }, espera);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, base, sucio, cot?.id, guardando, vivo.turno]);

  // Ctrl+S (⌘S en Mac) guarda la cotización en vez de abrir «Guardar página» del navegador.
  useEffect(() => {
    if (!editable) return;
    const tecla = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 's') return;
      e.preventDefault();
      if (porGuardar && !guardando) guardar();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  });

  /** El plan de cobro de la cotización, o el de los ajustes, o un solo cobro al terminar. */
  const planDe = (x: Pick<CotizacionDoc, 'plan_cobro'>): HitoCobro[] =>
    (x.plan_cobro && x.plan_cobro.length ? x.plan_cobro : ajustes?.plan_cobro && ajustes.plan_cobro.length ? ajustes.plan_cobro : PLAN_COBRO_BASE);

  // ── PDF ──
  const armarPDF = async (doc: CotizacionDoc, marca: 'BORRADOR' | 'ANULADA' | null) => {
    if (!empresa) throw new Error('Falta la empresa emisora.');
    let fotos: { url: string; caption: string }[] = [];
    if (doc.incluir_fotos && doc.informe_id) {
      // Las fotos de los puntos por resolver del informe técnico, con su descripción.
      const inf = await informesServicio.leer(doc.informe_id).catch(() => null);
      fotos = inf ? await fotosService.paraPDF(fotosParaCotizar(inf)).catch(() => []) : [];
    } else if (doc.incluir_fotos && doc.agendamiento_id) {
      const v = (await supabase.from('agendamientos').select('fotos').eq('id', doc.agendamiento_id).maybeSingle()).data as { fotos?: { path: string; caption: string }[] } | null;
      // Más las fotos de los informes de la visita (fase 11).
      const infs = ((await supabase.from('informes_visita').select('*').eq('agendamiento_id', doc.agendamiento_id).order('folio')).data || []) as InformeLleno[];
      fotos = await fotosService.paraPDF([...(v?.fotos || []), ...infs.flatMap(fotosDeInforme)].slice(0, 24)).catch(() => []);
    } else if (doc.incluir_fotos && doc.ot_id) {
      // Las fotos de los informes de visita de la OT, con su descripción.
      const infs = await informesService.deOT(doc.ot_id).catch(() => [] as InformeOT[]);
      const lista = infs.flatMap(x => x.fotos).slice(0, 24);
      const urls = await archivosOT.urls(lista.map(f => f.path)).catch(() => ({} as Record<string, string>));
      fotos = lista.map(f => ({ url: urls[f.path] || '', caption: f.caption || '' })).filter(f => f.url);
    } else if (doc.incluir_fotos && doc.levantamiento_id) {
      // Cotizaciones de antes, hechas desde un levantamiento.
      const lev = await levantamientosService.getById(doc.levantamiento_id).catch(() => null);
      fotos = await fotosService.paraPDF(lev?.data.fotos).catch(() => []);
    }
    const cli = clientes.find(c => c.id === doc.cliente_id) || doc.clientes || null;
    // De dónde viene (si está activado en Ajustes → Diseño del PDF): «Solicitud SOL-0012».
    let referencia: string | null = null;
    const conReferencia = datoEncabezadoVisible(ajustes?.pdf_diseno?.encabezado, 'referencia');
    if (conReferencia && doc.informe_id) {
      const i = (await supabase.from('informes_servicio').select('folio').eq('id', doc.informe_id).maybeSingle()).data as { folio: number } | null;
      if (i?.folio) referencia = `Informe técnico ${folioServicio(i.folio)}`;
    }
    if (conReferencia && !referencia && doc.solicitud_id) {
      const s = (await supabase.from('solicitudes').select('folio').eq('id', doc.solicitud_id).maybeSingle()).data as { folio: number } | null;
      if (s?.folio) referencia = `Solicitud SOL-${String(s.folio).padStart(4, '0')}`;
    }
    return pdf(
      <CotizacionPDF doc={doc} cliente={cli} empresa={empresa} vendedor={vendedor}
        sucursal={sitios.find(s => s.id === doc.sucursal_id) || null}
        contacto={contactos.find(c => c.id === doc.contacto_id) || null}
        importante={ajustes?.importante} correoAceptar={ajustes?.correo_aceptar}
        enlace={doc.token_publico && doc.estado !== 'Borrador' ? linkPublico(doc.token_publico) : null}
        marca={marca} fotos={fotos} planCobro={planDe(doc)} diseno={ajustes?.pdf_diseno} referencia={referencia}
        aceptacion={doc.estado === 'Aprobada' && doc.respondida_por && doc.respondida_at
          ? { nombre: doc.respondida_por, rut: doc.respondida_rut, fecha: doc.respondida_at, firma: doc.respuesta_firma } : null} />,
    ).toBlob();
  };

  const verPDF = async () => {
    try {
      if (d.estado === 'Borrador') {
        const doc = sucio || !cot ? await guardar(true) : cot;
        if (!doc) return;
        const blob = await armarPDF(doc, 'BORRADOR');
        abrirVentana(URL.createObjectURL(blob));
        return;
      }
      // Enviada/Aprobada/Rechazada: el PDF guardado al enviar, tal cual lo recibió el cliente.
      const ultimo = envios.find(e => e.pdf_path && e.revision === d.revision) || envios.find(e => e.pdf_path);
      if (ultimo?.pdf_path && d.estado !== 'Aprobada') {
        const url = await cotizadorService.urlArchivo(ultimo.pdf_path);
        if (url) { abrirVentana(url); return; }
      }
      const blob = await armarPDF(d, d.estado === 'Anulada' && !envios.length ? 'ANULADA' : null);
      saveAs(blob, nombrePDF(d, cliente?.nombre_cliente));
    } catch (e) { toastError('No se pudo generar el PDF: ' + (e instanceof Error ? e.message : '')); }
  };

  // ── Lo que deja: ¿paga los sueldos de hoy, los presupuestados y la utilidad? ──
  const { modelo: modeloCostos, valorHora, detalle: detalleCostos } = costos;
  const rent = useMemo(() => (fase27 && puedeCostos && modeloCostos?.tarifaEquilibrio ? rentabilidad({
    resultado: calc, lineas: d.items, partidas: d.partidas, modelo: modeloCostos, valorHora,
    utilidades: utilidadesDelProyecto(d.utilidades, ajustes?.utilidad_por_tipo), aPesos: d.moneda === 'UF' ? Number(d.valor_uf) || 1 : 1,
  }) : null), [fase27, puedeCostos, modeloCostos, valorHora, calc, d.items, d.partidas, d.utilidades, d.moneda, d.valor_uf, ajustes?.utilidad_por_tipo]);
  const reparto = useMemo(() => rent && repartoTrabajo({ contribucion: rent.contribucion, horas: rent.horasDe, modelo: modeloCostos, detalle: detalleCostos }),
    [rent, modeloCostos, detalleCostos]);

  // ── «¿Vamos bien?»: el análisis de la cotización abierta, con su gente externa ──
  const analisis = useMemo(() => (modal === 'vamos' && puedeCostos ? vamosBien({
    resultado: calc, lineas: d.items, partidas: d.partidas, utilidades: utilidadesDelProyecto(d.utilidades, ajustes?.utilidad_por_tipo), modelo: modeloCostos,
    gente: d.gente, pagos, moneda: d.moneda,
    aPesos: d.moneda === 'UF' ? Number(d.valor_uf) || 1 : 1,
  }) : null), [modal, puedeCostos, calc, d.items, d.partidas, d.utilidades, d.moneda, d.valor_uf, ajustes?.utilidad_por_tipo, modeloCostos, d.gente, pagos]);
  /** Sube la HH de esas líneas a lo que cuesta de verdad; devuelve cómo deshacerlo. */
  const ajustarHH = (ids: string[], factor: number) => {
    const antes = new Map(d.items.filter(l => ids.includes(l.id)).map(l => [l.id, { costo: l.costo, fuera: l.fuera, ajustada: l.ajustada, ganancia: l.ganancia }]));
    setItems(items => ajustarCostoHH(items, ids, factor, d.moneda));
    return () => setItems(items => items.map(l => ({ ...l, ...antes.get(l.id) })));
  };
  const abrirVamosBien = () => {
    if (d.moneda === 'UF' && !(Number(d.valor_uf) > 0)) { warning('Está en UF: escribe el valor de la UF para analizarla.'); return; }
    setModal('vamos');
  };

  // ── Revisar y enviar ──
  const avisos = useMemo(() => revisar(d, calc, cliente, {
    hoy, diasDeSiempre, correoContacto: contacto?.email, importante: ajustes?.importante, esQuienCotiza: puedeCostos,
    facturacionActiva: !!ajustes?.facturacion_activa,
    rentabilidad: rent,
  }), [d, calc, cliente, hoy, diasDeSiempre, contacto?.email, ajustes?.importante, ajustes?.facturacion_activa, puedeCostos, rent]);

  const datosMensaje = (doc: CotizacionDoc) => ({
    cliente: contacto?.nombre || cliente?.nombre_cliente || '',
    numero: folioDe(doc.folio), titulo: doc.titulo,
    total: formatMonto(doc.total, doc.moneda),
    enlace: doc.token_publico ? linkPublico(doc.token_publico) : '',
    vendedor: firmaVendedor(vendedor, empresa?.nombre || 'InnVolt'),
    empresa: empresa?.nombre || 'InnVolt',
  });

  // El mensaje se muestra ya escrito, con lo que hay en pantalla; el enlace se pone al enviar, si la cotización todavía no lo tiene.
  const mensajeEscrito = (plantilla: string) => {
    const m = datosMensaje(editable ? { ...d, total: calc.totales.total } : d);
    return llenarMensaje(plantilla, { ...m, enlace: m.enlace || '{enlace}' });
  };

  const abrirRevisar = async () => {
    let id = cot?.id;
    if (sucio || !cot) { const g = await guardar(true); if (!g) return; id = g.id; }
    if (fase15 && !autoriza && id) {
      const r = await revisarAprobacion(id);
      if (r?.motivo && r.estado !== 'aprobada') {
        if (r.estado === 'pendiente') { warning('Sigue esperando la aprobación de gerencia; te llega el aviso cuando respondan.'); return; }
        setPedirAprobacion(r.motivo);
        return;
      }
    }
    setModal('revisar');
  };

  const enviar = async (canal: Canal, datos: { para: string; telefono: string; mensajeWhatsapp: string; asunto: string; mensajeCorreo: string }) => {
    if (!cot) return;
    // Entre varios, alguien pudo cambiar algo con esta ventana ya abierta: se envía lo que se está viendo.
    if (sucio && !(await guardar(true))) return;
    try {
      const envioId = await cotizadorService.enviar(cot.id, canal, canal === 'whatsapp' ? datos.telefono : datos.para || datos.telefono);
      const doc = await recargarParaTodos();
      if (!doc) return;
      const blob = await armarPDF(doc, null);
      try { await cotizadorService.pdfDelEnvio(envioId, blob, doc.id, nombrePDF(doc)); } catch { warning('Quedó enviada, pero no se pudo guardar la copia del PDF.'); }
      saveAs(blob, nombrePDF(doc, cliente?.nombre_cliente));
      const m = datosMensaje(doc);
      if (canal === 'whatsapp' || canal === 'ambos') {
        const tel = datos.telefono.replace(/[^\d]/g, '');
        abrirVentana(`https://wa.me/${tel}?text=${encodeURIComponent(llenarMensaje(datos.mensajeWhatsapp, m))}`);
      }
      if (canal === 'correo' || canal === 'ambos') {
        const asunto = llenarMensaje(datos.asunto, m), cuerpo = llenarMensaje(datos.mensajeCorreo, m);
        // Con el correo automático configurado sale solo, con el PDF adjunto; si no (o si falla), se abre el correo del usuario.
        let salio = false;
        if (datos.para && await correoAutomatico()) {
          try {
            await enviarCorreo({ para: datos.para, asunto, texto: cuerpo, responderA: vendedor?.email, pdf: { nombre: nombrePDF(doc, cliente?.nombre_cliente), blob } });
            salio = true;
            success(`Correo enviado a ${datos.para} con el PDF adjunto`);
          } catch (e) { warning(`No salió el correo automático (${e instanceof Error ? e.message : 'error'}): se abre tu correo.`); }
        }
        if (!salio) window.location.href = `mailto:${encodeURIComponent(datos.para)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
      }
      setModal(null);
      cotizadorService.envios(cot.id).then(setEnvios).catch(() => {});
      success(modal === 'reenviar' ? 'Reenvío anotado' : `${folioDe(doc.folio)} enviada`);
    } catch (e) {
      const motivo = aprobacionRequerida(e);
      if (motivo) { setModal(null); setPedirAprobacion(motivo); return; }
      toastError(e instanceof Error ? e.message : (e as { message?: string } | null)?.message || 'No se pudo enviar');
    }
  };

  const pedirPrecios = async () => {
    if (!empresa) { toastError('Falta la empresa emisora.'); return; }
    const materiales = materialesConsolidados(d.items, d.partidas);
    if (!materiales.length) { warning('Esta cotización no tiene materiales con cantidad.'); return; }
    try {
      const folio = d.folio ? folioDe(d.folio) : 'Borrador';
      const blob = await pdf(
        <ListadoMaterialesPDF materiales={materiales} folio={folio} titulo={d.titulo} empresa={empresa}
          contacto={vendedor ? { nombre: vendedor.nombre, email: vendedor.email, telefono: vendedor.telefono } : null} />,
      ).toBlob();
      saveAs(blob, `Solicitud_precios_${folio}.pdf`);
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo armar el PDF'); }
  };

  const recargar = async () => { await recargarParaTodos(); setModal(null); };

  // ── Plantilla ──
  const elegirPlantilla = async (pid: string) => {
    const pl = plantillas.find(p => p.id === pid) || null;
    // Las aclaraciones no dependen de la plantilla (son las de los ajustes): solo se ponen las de
    // los ajustes si las que hay vinieron de una plantilla de antes; si se escribieron a mano, se respetan.
    const base = ajustes?.aclaraciones || '';
    const deUnaPlantilla = !!d.aclaraciones.trim() && d.aclaraciones.trim() !== base.trim()
      && plantillas.some(x => (x.aclaraciones || '').trim() === d.aclaraciones.trim());
    const aclaraciones = !d.aclaraciones.trim() || deUnaPlantilla ? base : d.aclaraciones;
    const escritos = [d.descripcion_general.trim() && 'la introducción', d.secciones.length && 'las secciones'].filter(Boolean);
    if (escritos.length && !(await confirmar(`Cambiar de plantilla reemplaza ${escritos.join(', ')} por los de «${pl?.nombre || 'Sin plantilla'}». ¿Seguir? (puedes deshacer hasta guardar)`))) return;
    const trae: Partial<CotizacionDoc> = !pl ? { plantilla_id: null, plantilla_version: null, aclaraciones } : {
      plantilla_id: pl.id, plantilla_version: pl.version, descripcion_general: pl.descripcion || '', aclaraciones,
      que_ve_cliente: pl.que_ve_cliente, titulo_valorizacion: pl.titulo_valorizacion,
      ...(ajustes?.usa_presentacion ? { secciones: pl.secciones || [] } : {}),
      ...(pl.plan_cobro && pl.plan_cobro.length ? { plan_cobro: pl.plan_cobro.map(h => ({ ...h })) } : {}),
    };
    // Deshacer devuelve solo lo que trajo la plantilla: lo demás pudo cambiar (también otra persona).
    setDeshacerPlantilla({ texto: `Se usó «${pl?.nombre || 'Sin plantilla'}».`,
      antes: Object.fromEntries((Object.keys(trae) as (keyof CotizacionDoc)[]).map(k => [k, d[k]])) });
    set(trae);
  };
  const plantillaActual = plantillas.find(p => p.id === d.plantilla_id);
  const versionNueva = editable && plantillaActual && d.plantilla_version && plantillaActual.version > d.plantilla_version ? plantillaActual : null;

  // ── Moneda ──
  const traerUF = async () => {
    setTrayendoUF(true);
    try {
      // El servidor la consulta en mindicador.cl y boostr.cl (la primera que responda); solo sirve la de hoy.
      const { uf } = await hhService.indicadores();
      if (uf.valor > 0 && !uf.anterior) set({ valor_uf: Math.round(uf.valor * 100) / 100, fecha_valor_uf: fechaLocal() });
      else warning('No se pudo obtener la UF de hoy; escríbela a mano.');
    } catch { warning('No se pudo obtener la UF de hoy; escríbela a mano.'); }
    finally { setTrayendoUF(false); }
  };
  const convertir = (a: Moneda) => {
    const uf = Number(d.valor_uf) || 0;
    if (!(uf > 0)) { warning('Escribe el valor de la UF.'); return; }
    const conv = (v: number, costo: boolean) => (a === 'UF' ? q(v / uf, costo ? 0.000001 : 0.0001) : q(v * uf, 1));
    setD(x => ({
      ...x, moneda: a, fecha_valor_uf: x.fecha_valor_uf || fechaLocal(),
      items: x.items.map(l => ({ ...l, costo: conv(l.costo || 0, true), precio: l.fuera ? l.precio : conv(l.precio || 0, false) })),
    }));
    setCambioMoneda(null);
  };

  // ── Secciones de la presentación ──
  const setSecciones = (f: (s: Seccion[]) => Seccion[]) => setD(x => ({ ...x, secciones: f(x.secciones) }));
  const conPresentacion = !!ajustes?.usa_presentacion || d.secciones.length > 0;

  // ── Receta: agregar y deshacer ──
  const agregarReceta = (lineas: Linea[], resp: Respuestas) => {
    if (!asistente) return;
    const { receta, partidaId } = asistente;
    recordadas.current.set(receta.id, resp);
    agregarLineas(partidaId, lineas);
    setPartidas(ps => ps.map(p => (p.id === partidaId && !p.nombre.trim() ? { ...p, nombre: receta.nombre } : p)));
    setRecetaAgregada({ partidaId, nombre: receta.nombre, cuantas: lineas.length, ids: lineas.map(l => l.id) });
    setAsistente(null);
  };
  // «Deshacer» vale mientras la partida siga como quedó.
  useEffect(() => {
    if (!recetaAgregada) return;
    const siguen = recetaAgregada.ids.every(i => d.items.some(l => l.id === i));
    if (!siguen) setRecetaAgregada(null);
  }, [d.items, recetaAgregada]);

  if (falta) return <div className="anim-in"><FaltaSQL /><p style={{ color: 'var(--muted)' }}>El cotizador nuevo necesita <b>supabase_fase4_cotizador_tecapp.sql</b>.</p></div>;
  if (cargando) return <div className="anim-in"><div className="skeleton" style={{ height: 420 }} /></div>;

  const resumenCliente = cliente ? [cliente.nombre_cliente, sucursal?.nombre, contacto?.nombre && `At. ${contacto.nombre}`].filter(Boolean).join(' · ') : 'Sin cliente';
  const resumenCot = `${d.moneda === 'UF' ? 'UF' : 'Pesos'} · ${QUE_VE.find(x => x.valor === d.que_ve_cliente)?.nombre} · válida hasta ${d.valida_hasta ? formatDate(d.valida_hasta) : '—'}`;
  const sueltas = d.items.filter(l => !l.partidaId || !d.partidas.some(p => p.id === l.partidaId));
  /** Lo que la IA sabe de la cotización al mejorar o escribir sus textos (sin precios: no los pone). */
  const contextoIA = (incluirIntro = true) => {
    const items = (ls: Linea[]) => ls.slice(0, 10).map(l => `   · ${l.descripcion}${l.cantidad ? ` (${l.cantidad} ${l.unidad || ''})`.replace(' )', ')') : ''}`).join('\n');
    return [
      d.titulo.trim() && `Título: ${d.titulo.trim()}`,
      cliente && `Cliente: ${[cliente.empresa, cliente.nombre_cliente].filter((x, i, a) => x && a.indexOf(x) === i).join(' · ')}`,
      incluirIntro && textoPlano(d.descripcion_general).trim() && `Introducción actual: ${textoPlano(d.descripcion_general).trim().slice(0, 600)}`,
      d.partidas.length > 0 && `Partidas:\n${d.partidas.map((p, i) => {
        const ls = d.items.filter(l => l.partidaId === p.id);
        return `${i + 1}. ${p.nombre || 'Sin nombre'}${p.cantidad > 1 ? ` (${p.cantidad} ${p.unidad})` : ''}${p.descripcion ? ` — ${textoPlano(p.descripcion).slice(0, 160)}` : ''}${ls.length ? `\n${items(ls)}` : ''}`;
      }).join('\n')}`,
      sueltas.length > 0 && `Ítems sin partida:\n${items(sueltas)}`,
    ].filter(Boolean).join('\n').slice(0, 2900);
  };
  const clientesF = buscaCliente.trim()
    ? clientes.filter(c => `${c.nombre_cliente} ${c.empresa || ''} ${c.rut || ''}`.toLowerCase().includes(buscaCliente.trim().toLowerCase())).slice(0, 8) : [];

  const menuMas: { texto: string; hacer: () => void; peligro?: boolean }[] = [];
  if (cot && d.estado === 'Enviada' && puedeEditar) {
    menuMas.push({ texto: 'Reenviar', hacer: () => setModal('reenviar') });
    menuMas.push({ texto: 'Volver a borrador', hacer: () => setModal('volver') });
  }
  if (cot && d.token_publico && d.estado !== 'Borrador') {
    menuMas.push({ texto: 'Copiar el enlace del cliente', hacer: () => { navigator.clipboard?.writeText(linkPublico(d.token_publico!)); success('Enlace copiado'); } });
  }
  // Los materiales consolidados, con los precios en blanco, para pedir precios a un proveedor.
  if (d.items.some(l => l.categoria === 'material' && Number(l.cantidad) > 0)) menuMas.push({ texto: 'Pedir precios a proveedor (PDF)', hacer: pedirPrecios });
  // Excel con costos (la hoja de ítems se vuelve a importar con «Importar planilla»).
  if (puedeCostos && d.items.length) menuMas.push({ texto: 'Descargar Excel (con costos)', hacer: () => {
    descargarExcel(hojasExcel(d, calc), nombrePDF(d, cliente?.nombre_cliente).replace(/\.pdf$/, '.xlsx'))
      .catch(e => toastError(e instanceof Error ? e.message : 'No se pudo armar el Excel'));
  } });
  if (cot && ['Borrador', 'Enviada'].includes(d.estado) && puedeEditar) menuMas.push({ texto: 'Anular', hacer: () => setModal('anular'), peligro: true });
  if (cot && d.estado === 'Aprobada' && puedeEditar && puedeAprobar) menuMas.push({ texto: 'Anular la aprobada', hacer: () => setModal('anular'), peligro: true });

  const bloqueResumen = (
    <aside id="cot-resumen" ref={medirResumen} className="columna-aparte" style={{ display: 'flex', flexDirection: 'column', gap: 12, alignSelf: 'start',
      // Al lado: queda a la vista y se desplaza aparte del editor (sin mover la página). Abajo: normal.
      ...(resumenAlLado ? {
        position: 'sticky', top: 12, maxHeight: 'var(--alto-libre, calc(100svh - 96px))',
        overflowY: 'auto', overscrollBehavior: 'contain', scrollbarGutter: 'stable', paddingRight: 2,
      } : {}) }}>
      <div className="panel-y" style={{ padding: '1rem' }}>
        <p className="section-label" style={{ marginTop: 0 }}>Lo que paga el cliente</p>
        {[['Subtotal', calc.totales.subtotal], ...(calc.totales.descuento ? [['Descuento', -calc.totales.descuento]] : []),
          ...(calc.totales.exento ? [['Neto afecto', calc.totales.afecto], ['Exento (sin IVA)', calc.totales.exento]] : [['Neto', calc.totales.neto]]),
          ['IVA 19 %', calc.totales.iva]].map(([t, v]) => (
          <div key={t as string} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-md)', padding: '0.2rem 0', color: 'var(--text)' }}>
            <span style={{ color: 'var(--muted)' }}>{t}</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatMonto(v as number, d.moneda)}</span>
          </div>
        ))}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-lg)', fontWeight: 800, padding: '0.5rem 0 0', borderTop: '1px solid var(--border2)', marginTop: 4, color: 'var(--text)' }}>
          <span>Total</span><span>{formatMonto(calc.totales.total, d.moneda)}</span>
        </div>
        {d.moneda === 'UF' && <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', margin: '6px 0 0' }}>
          {calc.totales.totalClp !== null ? <>En pesos: {formatMonto(calc.totales.totalClp, 'CLP')} (UF {Number(d.valor_uf).toLocaleString('es-CL')})</> : 'Falta el valor de la UF.'}</p>}
        {cobro.materiales > 0 && (editable || cobro.fuera > 0) && (
          <div style={{ borderTop: '1px solid var(--border2)', marginTop: 10, paddingTop: 10 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 'var(--fs-md)', color: 'var(--text)', cursor: editable ? 'pointer' : 'default' }}>
              <input type="checkbox" checked={cobro.que === 'nada'} disabled={!editable} style={{ accentColor: 'var(--y-brand)', width: 16, height: 16, marginTop: 2, flexShrink: 0 }}
                onChange={e => { const cobrar = !e.target.checked; setItems(items => cobrarMateriales(items, cobrar)); }} />
              Cobrar solo la mano de obra
            </label>
            <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', margin: '4px 0 0' }}>
              {cobro.fuera === 0 ? 'Los materiales quedan en la lista, con sus cantidades y sin precio.'
                : <>{cobro.que === 'nada' ? 'Los materiales van' : `${cobro.fuera} de ${cobro.materiales} materiales van`} en la lista, sin precio. No se cobran {formatMonto(cobro.neto, d.moneda)} netos.</>}
            </p>
          </div>
        )}
      </div>
      {puedeCostos && verCostos && <CuadroInterno internos={calc.internos} moneda={d.moneda} />}
      {puedeCostos && verCostos && fase27 && (
        <PanelRentabilidad r={rent} reparto={reparto} tipoTrabajo={d.tipo_trabajo}
          onMarcarPropias={editable ? () => setItems(items => marcarPropias(items, d.partidas)) : null} />
      )}
      {editable && avisos.length > 0 && (
        <div className="panel-y" style={{ padding: '1rem' }}>
          <p className="section-label" style={{ marginTop: 0 }}>Antes de enviar</p>
          {avisos.slice(0, 8).map((a, i) => (
            <button key={i} type="button" onClick={() => a.ir && irA(a.ir)}
              style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: '0.4rem 0', cursor: a.ir ? 'pointer' : 'default', fontSize: 'var(--fs-sm)', color: a.nivel === 'rojo' ? 'var(--danger)' : 'var(--warning)' }}>
              • {a.texto}</button>
          ))}
          {avisos.length > 8 && <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', margin: 0 }}>y {avisos.length - 8} más.</p>}
        </div>
      )}
      <div className="panel-y" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {editable && <>
          <p className="section-label" style={{ margin: 0 }}>Agregar partida</p>
          <button className="btn btn-ghost" style={{ justifyContent: 'flex-start' }} onClick={() => agregarPartida('instalacion')} title="Cada producto trae su mano de obra, ligada a él"><Plus size={14} /> Partida de instalación</button>
          <button className="btn btn-ghost" style={{ justifyContent: 'flex-start' }} onClick={() => agregarPartida('venta')} title="Venta de producto: solo el producto, sin mano de obra"><Plus size={14} /> Partida de venta</button>
          <button className="btn btn-ghost" style={{ justifyContent: 'flex-start' }} onClick={() => agregarPartida('cargo')} title="Traslado, logística, viático… Se cobra tal cual: monto fijo o un % de la cotización"><Plus size={14} /> Cargo operacional</button>
          <button className="btn btn-ghost" style={{ justifyContent: 'flex-start' }} onClick={() => setModal('rapida')}
            title="Equipo, materiales y operación en pocos pasos, con el semáforo de rentabilidad"><Zap size={14} /> Cotización rápida</button>
          <button className="btn btn-ghost" style={{ justifyContent: 'flex-start' }} onClick={abrirIA}><Sparkles size={14} /> Cotizar con IA</button>
          <button className="btn btn-ghost" style={{ justifyContent: 'flex-start' }} onClick={() => setModal('planilla')}
            title="Partidas, ítems con costo, textos y plan desde un Excel"><FileSpreadsheet size={14} /> Importar planilla</button>
          {d.agendamiento_id && <button className="btn btn-ghost" style={{ justifyContent: 'flex-start', borderColor: 'var(--y-brand)' }} onClick={() => setModal('levantamiento')}
            title="Revisa lo detectado en los informes de la visita y créalo como partidas"><ClipboardList size={14} /> Desde el levantamiento</button>}
        </>}
        {puedeCostos && (
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 'var(--fs-md)', color: 'var(--text)', cursor: 'pointer' }}>
            <input type="checkbox" checked={verCostos} style={{ accentColor: 'var(--y-brand)', width: 16, height: 16 }}
              onChange={e => { setVerCostos(e.target.checked); try { localStorage.setItem(VER_COSTOS, e.target.checked ? '1' : '0'); } catch { /* opcional */ } }} />
            Ver costos <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>(no salen en el PDF)</span>
          </label>
        )}
      </div>
    </aside>
  );

  function irA(elId: string) {
    const bloque = elId.replace('cot-bloque-', '') as Bloque;
    if (elId.startsWith('cot-bloque-')) setAbierto(a => ({ ...a, [bloque]: true }));
    setTimeout(() => document.getElementById(elId)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
  }

  return (
    <div className="anim-in" style={editable ? { paddingBottom: 76 } : undefined} onBlur={() => vivo.estoyEn(null)}
      onFocus={e => vivo.estoyEn(e.target.closest<HTMLElement>('[data-vivo]')?.dataset.vivo ?? null)}>
      <MarcasEnVivo vivo={vivo} />
      {/* Abajo a la derecha, siempre a mano: el total (en pantallas sin la columna del resumen) y Guardar (y Ctrl+S). */}
      {(editable || d.items.length > 0) && (
        <div className="barra-flotante">
          {d.items.length > 0 && !resumenAlLado && (
            <button type="button" className="cot-total-flotante" onClick={() => document.getElementById('cot-resumen')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              title="Ver el resumen" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 1, padding: '0.4rem 0.85rem', borderRadius: 12, cursor: 'pointer',
                background: 'rgb(var(--surface))', color: 'var(--text)', border: '1px solid var(--borde-marca)', boxShadow: 'var(--shadow-pop)' }}>
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>Total con IVA</span>
              <b style={{ fontSize: 'var(--fs-lg)', fontVariantNumeric: 'tabular-nums' }}>{formatMonto(calc.totales.total, d.moneda)}</b>
              {puedeCostos && verCostos && <span style={{ fontSize: 'var(--fs-xs)', color: calc.internos.utilidad < 0 ? 'var(--danger)' : 'var(--success)' }}>utilidad {porcentaje(calc.internos.margen)}</span>}
            </button>
          )}
          {editable && (
            <button type="button" onClick={() => guardar()} disabled={!porGuardar || guardando}
              title={porGuardar ? 'Guardar (Ctrl+S)' : 'Todo guardado'} aria-live="polite"
              className={porGuardar ? 'btn btn-primary' : 'btn btn-ghost'}
              style={{ borderRadius: 999, padding: porGuardar ? '0.75rem 1.35rem' : '0.55rem 1rem', gap: 8, fontWeight: 700, fontSize: porGuardar ? 'var(--fs-lg)' : '0.8rem',
                height: 'auto', opacity: 1, transition: 'padding .15s, font-size .15s',
                ...(porGuardar ? {} : { background: 'rgb(var(--surface))', color: 'var(--muted)', border: '1px solid rgb(var(--line))', cursor: 'default', boxShadow: 'var(--shadow-soft)' }) }}>
              {guardando ? <><Loader2 size={16} className="iv-spin" /> Guardando…</>
                : porGuardar ? <><Save size={16} /> {cot ? 'Guardar cambios' : 'Guardar'}</>
                : <><CheckCircle2 size={15} color="var(--success)" /> {autoguardado ? `Guardado solo ${autoguardado.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })}` : 'Guardado'}</>}
            </button>
          )}
        </div>
      )}
      {/* Encabezado: N°, estado y los botones del estado. */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
        <div style={{ minWidth: 0 }}>
          <p className="pg-eyebrow"><Link href="/cotizador/historial" className="pg-volver"><ChevronLeft size={14} aria-hidden /> Cotizaciones</Link></p>
          <h1 className="pg-title" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            {cot ? `Cotización ${folioDe(cot.folio)}` : 'Nueva cotización'}
            {cot && <EstadoPill estado={d.estado} vencida={vencida} />}
            {d.revision > 0 && <span className="badge" style={{ background: 'var(--bg3)', color: 'var(--muted)', fontSize: 'var(--fs-xs)' }}>Revisión {d.revision}</span>}
          </h1>
          <p className="pg-subtitle">
            {cot ? [cliente?.nombre_cliente, `creada el ${formatDate(cot.created_at)}`, vendedor ? `responsable: ${vendedor.nombre}` : '', cot.origen_id ? 'copia de otra cotización' : ''].filter(Boolean).join(' · ')
              : 'Todavía no tiene N°: lo toma al guardarla por primera vez.'}
          </p>
          <PersonasEnVivo vivo={vivo} equipo={editable ? usuarios.flatMap(u => (u.id && u.id !== perfil?.id ? [{ id: u.id, nombre: u.nombre }] : [])) : null} onInvitar={invitar}
            onCopiar={() => { navigator.clipboard?.writeText(location.href); success('Enlace copiado: lo abre quien tenga cuenta en InnVolt'); }} />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {cot && <button className="btn btn-ghost" onClick={() => setModal('historial')}><History size={14} /> Historial</button>}
          {cot && puedeEditar && <button className="btn btn-ghost" onClick={async () => {
            if (sucio && !(await confirmar('Hay cambios sin guardar que no van en la copia. ¿Clonar igual?'))) return;
            try { const nuevo = await cotizadorService.clonar(cot.id); success('Copia creada'); router.push(`/cotizador?edit=${nuevo}`); }
            catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo clonar'); }
          }}><Copy size={14} /> Clonar</button>}
          {fase27 && puedeCostos && d.items.length > 0 && <button className="btn btn-ghost" onClick={abrirVamosBien} title="Si conviene, cuánto deja y cuánto paga de mantener la empresa (interno)"><Gauge size={14} /> ¿Vamos bien?</button>}
          {editable ? (<>
            <button className="btn btn-ghost" onClick={verPDF} disabled={guardando}><Eye size={14} /> Vista previa del PDF</button>
            <button className="btn btn-primary" onClick={abrirRevisar} disabled={guardando}><Send size={14} /> Revisar y enviar</button>
          </>) : cot && (<>
            <button className="btn btn-ghost" onClick={verPDF}><FileDown size={14} /> PDF</button>
            {d.estado === 'Enviada' && puedeAprobar && <button className="btn btn-ghost" onClick={() => setModal('rechazar')}><XCircle size={14} /> Rechazada</button>}
            {d.estado === 'Enviada' && puedeAprobar && <button className="btn btn-primary" onClick={() => setModal('aprobar')}><CheckCircle2 size={14} /> Aprobada por el cliente</button>}
          </>)}
          {menuMas.length > 0 && (
            <MenuAcciones etiqueta="Más acciones" ancho={240}>
              {cerrar => menuMas.map(m => (
                <button key={m.texto} type="button" style={{ ...opcionMenu, color: m.peligro ? 'var(--danger)' : 'var(--text)' }} onClick={() => { cerrar(); m.hacer(); }}>{m.texto}</button>
              ))}
            </MenuAcciones>
          )}
        </div>
      </div>

      {cot && d.estado === 'Aprobada' && 'trabajo_estado' in cot && (
        <div className="panel-y" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '0.8rem 1rem', marginBottom: 14 }}>
          <ChipTrabajo estado={cot.trabajo_estado} />
          <span style={{ flex: '1 1 240px', fontSize: 'var(--fs-md)' }}>Esta cotización ya es un trabajo: su avance, costos, cobranza y documentos están en su ficha.</span>
          <Link className="btn btn-primary" href={enlaceTrabajo(cot.id)}>Abrir el trabajo <ArrowRight size={14} aria-hidden /></Link>
        </div>
      )}
      {cot && fase15 && <BannerAprobacion cot={cot} autoriza={autoriza} onCambio={recargarParaTodos} />}
      {pedirAprobacion && cot && <PedirAprobacion cotId={cot.id} folio={folioDe(cot.folio)} motivo={pedirAprobacion}
        onCerrar={() => setPedirAprobacion(null)} onListo={() => { setPedirAprobacion(null); recargarParaTodos(); }} />}
      {cot && d.estado !== 'Borrador' && <EstadoActual d={d} envios={envios} equipo={equipo} onAbrir={async p => { const u = await cotizadorService.urlArchivo(p); if (u) abrirVentana(u); }} />}
      {!puedeEditar && <p style={{ fontSize: 'var(--fs-md)', color: 'var(--muted)', marginBottom: 10 }}>Solo lectura: no tienes permiso para editar cotizaciones.</p>}

      <div ref={medirEditor} className="cot-grid"
        style={{ display: 'grid', gap: 16, gridTemplateColumns: resumenAlLado ? 'minmax(0,1fr) 17rem' : 'minmax(0,1fr)', alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          {/* Título */}
          <fieldset data-vivo="titulo" disabled={!editable} style={{ border: 'none', margin: 0, padding: 0 }}>
            <label htmlFor="cot-titulo" style={etiqueta}>Título de la cotización (lo lee el cliente)</label>
            <input id="cot-titulo" className="input" value={d.titulo} maxLength={200} onChange={e => set({ titulo: e.target.value })}
              onBlur={() => { if (d.titulo !== d.titulo.trim()) set({ titulo: d.titulo.trim() }); }}
              placeholder="Por ejemplo: Normalización eléctrica, salas de tableros pisos 17, 22 y 23"
              style={{ fontSize: 'var(--fs-lg)', fontWeight: 700, padding: '0.75rem 1rem' }} />
          </fieldset>

          {/* Plantilla */}
          <section data-vivo="plantilla" className="panel-y" style={{ padding: '0.6rem 1rem', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <span className="pg-eyebrow" style={{ margin: 0 }}>Plantilla</span>
            <select aria-label="Plantilla" className="input" style={{ maxWidth: 320 }} disabled={!editable} value={d.plantilla_id || ''} onChange={e => elegirPlantilla(e.target.value)}>
              <option value="">Sin plantilla</option>
              {plantillas.map(p => <option key={p.id} value={p.id}>{p.nombre}{p.es_la_de_siempre ? ' · la de siempre' : ''}</option>)}
            </select>
            {d.plantilla_version ? <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>versión {d.plantilla_version}</span> : null}
            {versionNueva && <button type="button" className="btn btn-ghost btn-xs" onClick={() => elegirPlantilla(versionNueva.id)} style={{ color: 'var(--warning)' }}>
              La plantilla cambió (versión {d.plantilla_version} → {versionNueva.version}): traer la nueva</button>}
            {puedeAprobar && <Link className="toque" href="/cotizador/plantillas" style={{ marginLeft: 'auto', fontSize: 'var(--fs-sm)' }}>Administrar plantillas</Link>}
            {deshacerPlantilla && (
              <div style={{ width: '100%', display: 'flex', gap: 10, fontSize: 'var(--fs-md)', background: 'var(--bg3)', borderRadius: 8, padding: '0.4rem 0.7rem' }}>
                <span style={{ flex: 1 }}>{deshacerPlantilla.texto}</span>
                <button type="button" onClick={() => { set(deshacerPlantilla.antes); setDeshacerPlantilla(null); }} style={{ background: 'none', border: 'none', color: 'var(--y)', textDecoration: 'underline', cursor: 'pointer' }}>Deshacer</button>
                <button type="button" onClick={() => setDeshacerPlantilla(null)} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer' }}>✕</button>
              </div>
            )}
          </section>

          {cliente?.estado_pago && cliente.estado_pago !== 'al_dia' && (
            <p role="alert" style={{ margin: 0, borderRadius: 10, padding: '0.6rem 0.8rem', fontSize: 'var(--fs-md)', fontWeight: 600,
              background: cliente.estado_pago === 'bloqueado' ? 'rgba(220,38,38,.1)' : 'rgba(217,119,6,.1)', color: cliente.estado_pago === 'bloqueado' ? 'var(--danger)' : 'var(--warning)' }}>
              {cliente.estado_pago === 'bloqueado' ? '⛔ El cliente está bloqueado por pagos pendientes: no se le puede enviar.' : '⚠ El cliente no está al día con sus pagos.'}
              {cliente.nota_pago ? ` ${cliente.nota_pago}` : ''}
            </p>
          )}

          {/* 1. Cliente */}
          <BloquePlegable id="cot-bloque-cliente" vivo="cliente" titulo="Cliente" resumen={resumenCliente} abierto={abierto.cliente}
            onAlternar={() => setAbierto(a => ({ ...a, cliente: !a.cliente }))} marcado={!d.cliente_id && !!cot}>
            <fieldset disabled={!editable} style={{ border: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))', gap: 12 }}>
              <div style={{ gridColumn: '1 / -1', position: 'relative' }}>
                <span style={etiqueta}>Cliente *</span>
                {cliente && !buscaCliente ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <b style={{ color: 'var(--text)' }}>{cliente.nombre_cliente}</b>
                    <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>{cliente.empresa ? `${cliente.empresa} · ` : ''}{cliente.rut ? `RUT ${cliente.rut}` : 'Sin RUT'}{cliente.email ? ` · ${cliente.email}` : ''}</span>
                    {editable && <button type="button" className="btn btn-ghost btn-xs" onClick={() => setBuscaCliente(' ')}>Cambiar</button>}
                  </div>
                ) : (
                  <>
                    <div style={{ position: 'relative' }}>
                      <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }} />
                      <input aria-label="Buscar el cliente" className="input" autoFocus={!!buscaCliente} value={buscaCliente.trimStart()} onChange={e => setBuscaCliente(e.target.value)} placeholder="Buscar por nombre, empresa o RUT…" style={{ paddingLeft: '2rem' }} />
                    </div>
                    {clientesF.length > 0 && (
                      <div style={{ position: 'absolute', zIndex: 20, left: 0, right: 0, marginTop: 4, background: 'var(--bg2)', border: '1px solid var(--border2)', borderRadius: 8, overflow: 'hidden' }}>
                        {clientesF.map(c => (
                          <button key={c.id} type="button" onClick={() => { proponerContacto.current = true; set({ cliente_id: c.id, clientes: c, sucursal_id: null, contacto_id: null }); setBuscaCliente(''); proponerUtilidad(c.id); }}
                            style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.5rem 0.75rem', background: 'none', border: 'none', borderBottom: '1px solid var(--border2)', cursor: 'pointer', color: 'var(--text)', fontSize: 'var(--fs-md)' }}>
                            <b>{c.nombre_cliente}</b> <span style={{ color: 'var(--muted)', fontSize: 'var(--fs-xs)' }}>{c.empresa || ''} {c.rut || ''}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {cliente && <button type="button" className="btn btn-ghost btn-xs" style={{ marginTop: 6 }} onClick={() => setBuscaCliente('')}>Mantener {cliente.nombre_cliente}</button>}
                  </>
                )}
              </div>
              <label><span style={etiqueta}>Sucursal (dónde se hace el trabajo)</span>
                <select className="input" disabled={!d.cliente_id || !editable} value={d.sucursal_id || ''} onChange={e => set({ sucursal_id: e.target.value || null })}>
                  <option value="">{sitios.length ? 'Sin sucursal' : 'El cliente no tiene sucursales'}</option>
                  {sitios.map(s => <option key={s.id} value={s.id}>{s.nombre}{s.comuna ? ` · ${s.comuna}` : ''}</option>)}
                </select></label>
              <label><span style={etiqueta}>Contacto (a quién va dirigida)</span>
                <select className="input" disabled={!d.cliente_id || !editable} value={d.contacto_id || ''} onChange={e => set({ contacto_id: e.target.value || null })}>
                  <option value="">{contactos.length ? 'Sin contacto' : 'El cliente no tiene contactos'}</option>
                  {contactos.map(c => <option key={c.id} value={c.id}>{c.nombre}{c.email ? ` · ${c.email}` : ' · sin correo'}</option>)}
                </select></label>
              <label><span style={etiqueta}>Responsable (sus datos van en el PDF)</span>
                <select className="input" disabled={!editable || usuarios.length === 0} value={vendedor?.id || ''}
                  onChange={e => {
                    const u = equipo[e.target.value];
                    // La empresa emisora es la del usuario (Usuarios); si no tiene, sigue la que estaba.
                    set({ vendedor_id: e.target.value || null, ...(u?.empresa_id ? { empresa_id: u.empresa_id } : {}) });
                  }}>
                  {!vendedor && <option value="">—</option>}
                  {usuarios.map(u => <option key={u.id} value={u.id}>{u.nombre}{u.cargo ? ` · ${u.cargo}` : ''}{u.id === perfil?.id ? ' (tú)' : ''}</option>)}
                </select>
                {vendedor && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>
                  {[vendedor.telefono || 'sin teléfono (el PDF pone el de la empresa)', vendedor.email].filter(Boolean).join(' · ')}
                  {empresas.length > 1 && empresa ? ` · ${empresa.nombre}` : ''}
                </span>}
              </label>
              {(proyectos.length > 0 || d.proyecto_id) && (
                <label><span style={etiqueta}>Proyecto</span>
                  <select className="input" disabled={!editable} value={d.proyecto_id || ''} onChange={e => set({ proyecto_id: e.target.value || null })}>
                    <option value="">Sin proyecto</option>
                    {proyectos.filter(p => !d.cliente_id || !p.cliente_id || p.cliente_id === d.cliente_id || p.id === d.proyecto_id).map(p => <option key={p.id} value={p.id}>{folioProyecto(p.folio)} · {p.nombre}</option>)}
                  </select></label>
              )}
              {(d.solicitud_id || d.levantamiento_id || d.ot_id || d.agendamiento_id || d.informe_id) && (
                <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={etiqueta}>Origen</span>
                  {d.ot_id && <Link href={`/ordenes/${d.ot_id}`}>Viene de una OT: al aprobarse, el trabajo sigue en ella</Link>}
                  {d.solicitud_id && <Link href="/solicitudes">Viene de una solicitud</Link>}
                  {d.agendamiento_id && <Link href="/agenda">Viene de una visita de la agenda</Link>}
                  {d.informe_id && <Link href={`/informes/${d.informe_id}`}>Viene de un informe técnico{desdeInforme?.id === d.informe_id ? ` (${folioServicio(desdeInforme.folio)})` : ''}</Link>}
                  {(d.levantamiento_id || d.ot_id || d.agendamiento_id || d.informe_id) && (
                    <label style={{ display: 'flex', gap: 6, alignItems: 'center', color: 'var(--text)' }}>
                      <input type="checkbox" checked={!!d.incluir_fotos} onChange={e => set({ incluir_fotos: e.target.checked })} style={{ accentColor: 'var(--y-brand)' }} />
                      {d.informe_id ? 'Incluir las fotos del informe en el PDF' : d.ot_id || d.agendamiento_id ? 'Incluir las fotos de la visita en el PDF' : 'Incluir las fotos del levantamiento en el PDF'}
                    </label>
                  )}
                </div>
              )}
            </fieldset>
          </BloquePlegable>

          {/* 2. Cotización */}
          <BloquePlegable id="cot-bloque-cotizacion" vivo="cotizacion" titulo="Cotización" resumen={resumenCot} abierto={abierto.cotizacion}
            onAlternar={() => setAbierto(a => ({ ...a, cotizacion: !a.cotizacion }))}>
            <fieldset disabled={!editable} style={{ border: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))', gap: 12 }}>
              <div>
                <span style={etiqueta}>Válida hasta</span>
                <input className="input" type="date" value={d.valida_hasta || ''} onChange={e => set({ valida_hasta: e.target.value, valida_hasta_a_mano: true })} style={{ maxWidth: 180 }} />
                {editable && <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', margin: '4px 0 0' }}>
                  {d.valida_hasta_a_mano
                    ? <>Escrita a mano: al enviarla se respeta. <button type="button" onClick={() => set({ valida_hasta: sumarDias(hoy, diasDeSiempre), valida_hasta_a_mano: false })} style={{ background: 'none', border: 'none', color: 'var(--y)', textDecoration: 'underline', cursor: 'pointer', fontSize: 'var(--fs-xs)' }}>Contarla desde el envío</button></>
                    : `Al enviarla se cuenta desde ese día: ${diasDeSiempre} días.`}</p>}
              </div>
              <div>
                <span style={etiqueta}>Moneda</span>
                <div style={{ display: 'inline-flex', border: '1px solid var(--border2)', borderRadius: 8, padding: 2 }}>
                  {(['CLP', 'UF'] as const).map(m => (
                    <button key={m} type="button" onClick={() => { if (m === d.moneda) { setCambioMoneda(null); return; } if (!d.items.length) set({ moneda: m }); else setCambioMoneda(m); }}
                      className="btn btn-sm" style={{ background: (cambioMoneda ?? d.moneda) === m ? 'var(--y-brand)' : 'transparent', color: (cambioMoneda ?? d.moneda) === m ? 'var(--on-accent)' : 'var(--muted)' }}>
                      {m === 'CLP' ? 'Pesos (CLP)' : 'UF'}</button>
                  ))}
                </div>
              </div>
              {(d.moneda === 'UF' || cambioMoneda) && (
                <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end', background: 'var(--bg3)', borderRadius: 10, padding: '0.7rem' }}>
                  <label><span style={etiqueta}>Valor de la UF</span>
                    <NumeroInput className="input" min={0} prefijo="$" value={d.valor_uf} onChange={v => set({ valor_uf: v || null })} onVacio={() => set({ valor_uf: null })} envoltura={{ width: 150 }} /></label>
                  <label><span style={etiqueta}>Al día</span>
                    <input className="input" type="date" value={d.fecha_valor_uf || ''} onChange={e => set({ fecha_valor_uf: e.target.value })} /></label>
                  <button type="button" className="btn btn-ghost" onClick={traerUF} disabled={trayendoUF}>{trayendoUF ? <Loader2 size={14} className="iv-spin" /> : <RotateCcw size={14} />} UF de hoy</button>
                  {cambioMoneda && <>
                    <button type="button" className="btn btn-ghost" onClick={() => setCambioMoneda(null)}>Cancelar</button>
                    <button type="button" className="btn btn-primary" disabled={!(Number(d.valor_uf) > 0)} onClick={() => convertir(cambioMoneda)}>Convertir a {cambioMoneda === 'UF' ? 'UF' : 'pesos'}</button>
                    <p style={{ width: '100%', fontSize: 'var(--fs-xs)', color: 'var(--muted)', margin: 0 }}>Los costos y los precios se convierten con este valor; las utilidades no cambian. La vuelta no es exacta.</p>
                  </>}
                </div>
              )}
              <div style={{ gridColumn: '1 / -1' }}>
                <span style={etiqueta}>Qué ve el cliente en el PDF</span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 8 }}>
                  {QUE_VE.map(o => (
                    <label key={o.valor} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', border: `1px solid ${d.que_ve_cliente === o.valor ? 'var(--y-brand)' : 'var(--border2)'}`, background: d.que_ve_cliente === o.valor ? 'var(--y-soft)' : 'transparent', borderRadius: 10, padding: '0.6rem', cursor: 'pointer' }}>
                      <input type="radio" name="que-ve" checked={d.que_ve_cliente === o.valor} onChange={() => set({ que_ve_cliente: o.valor })} style={{ accentColor: 'var(--y-brand)', marginTop: 3 }} />
                      <span><b style={{ display: 'block', fontSize: 'var(--fs-md)', color: 'var(--text)' }}>{o.nombre}</b><span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>{o.ayuda}</span></span>
                    </label>
                  ))}
                </div>
              </div>
              {fase27 && (
                <label><span style={etiqueta}>Tipo de trabajo</span>
                  <select className="input" value={d.tipo_trabajo || ''} onChange={e => set({ tipo_trabajo: e.target.value || null })}>
                    <option value="">Sin elegir</option>
                    {TIPOS_TRABAJO.map(t => <option key={t} value={t}>{t}</option>)}
                  </select></label>
              )}
              {fase27 && puedeCostos && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <span style={etiqueta}>Utilidad de este proyecto (de lo que paga el cliente): con ella entra todo lo nuevo, también lo del catálogo</span>
                  <UtilidadProyecto valores={utilProyecto} editable={editable}
                    origen={d.utilidades && Object.keys(d.utilidades).length ? (origenUtilidad || 'De esta cotización') : 'La de Ajustes (punto de partida)'}
                    onCambiar={u => set({ utilidades: u })}
                    onAplicar={() => setItems(items => aplicarUtilidadDelProyecto(items, utilProyecto, esCargoL))} />
                </div>
              )}
              {ajustes && 'plan_cobro' in ajustes && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <span style={etiqueta}>Forma de pago (cobros por hitos: cada uno cae en «Por facturar» cuando corresponde)</span>
                  <PlanCobro plan={planDe(d)} editable={editable} onCambiar={p => set({ plan_cobro: p })}
                    total={d.moneda === 'UF' ? calc.totales.totalClp ?? undefined : calc.totales.total} valorUF={d.valor_uf} />
                </div>
              )}
            </fieldset>
          </BloquePlegable>

          {/* 3. Introducción */}
          <BloquePlegable id="cot-bloque-descripcion" vivo="descripcion" titulo="Introducción" resumen={textoPlano(d.descripcion_general).slice(0, 100) || 'Sin introducción'}
            abierto={abierto.descripcion} onAlternar={() => setAbierto(a => ({ ...a, descripcion: !a.descripcion }))}>
            <span style={etiqueta}>Introducción (la lee el cliente al comienzo, antes de la valorización)</span>
            <EditorFormato valor={d.descripcion_general} editable={editable && !vivo.ocupado('descripcion')} onCambiar={t => set({ descripcion_general: t })} alto={130} etiqueta="Introducción"
              ia={{ tipo: 'introduccion', contexto: () => contextoIA(false) }}
              placeholder="De qué trata el trabajo: qué necesita el cliente, qué proponemos y qué resultado tendrá." />
          </BloquePlegable>

          {/* 4. Presentación */}
          {conPresentacion && (
            <BloquePlegable id="cot-bloque-presentacion" titulo="Presentación" resumen={d.secciones.length ? `${d.secciones.length} sección${d.secciones.length === 1 ? '' : 'es'}${d.secciones[0]?.tipo === 'portada' ? ' · con portada' : ''}` : 'Sin portada ni secciones'}
              abierto={abierto.presentacion} onAlternar={() => setAbierto(a => ({ ...a, presentacion: !a.presentacion }))}>
              <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', margin: '0 0 10px' }}>
                {d.secciones[0]?.tipo === 'portada' ? 'La portada es la hoja 1, con el N°; las secciones siguen a la introducción y la valorización empieza en una hoja nueva.'
                  : 'Las secciones siguen a la introducción; la valorización empieza en una hoja nueva.'}
                {!ajustes?.usa_presentacion && ' La presentación está apagada: estas secciones se conservan y se imprimen, pero no se agregan otras.'}
              </p>
              <EditorSecciones secciones={d.secciones} editable={editable} puedeAgregar={!!ajustes?.usa_presentacion} tituloCot={d.titulo} onCambiar={setSecciones} contextoIA={contextoIA}
                ocupada={clave => !!vivo.ocupado(`s:${clave}`)} />
            </BloquePlegable>
          )}

          {/* 5. Valorización */}
          <div id="cot-valorizacion" data-vivo="valorizacion" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '0.4rem 0' }}>
            <span style={{ flex: 1, height: 1, background: 'var(--border2)' }} />
            <span className="pg-eyebrow" style={{ margin: 0 }}>Valorización · título en el PDF</span>
            <input aria-label="Título de la valorización" className="input" value={d.titulo_valorizacion || ''} disabled={!editable} maxLength={80} onChange={e => set({ titulo_valorizacion: e.target.value })}
              placeholder={TITULO_VALORIZACION} style={{ width: 240, fontWeight: 700 }} />
            <span style={{ flex: 1, height: 1, background: 'var(--border2)' }} />
          </div>

          {/* 6. Presupuesto */}
          <section id="cot-presupuesto" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {d.partidas.length === 0 && d.items.length === 0 && (
              <p style={{ border: '1px dashed var(--border2)', borderRadius: 12, padding: '1.5rem', textAlign: 'center', color: 'var(--muted)', margin: 0 }}>
                {editable ? 'Empieza con una partida: lo que el cliente lee como una línea con precio, por ejemplo «Tablero piso 2».' : 'Esta cotización no tiene líneas.'}
              </p>
            )}
            {d.partidas.map((p, i) => (
              <TarjetaPartida key={p.id} partida={p} indice={i} total={d.partidas.length} lineas={d.items.filter(l => l.partidaId === p.id)}
                calc={calc} moneda={d.moneda} valorUf={d.valor_uf} queVe={d.que_ve_cliente} verCostos={puedeCostos && verCostos} editable={editable}
                catalogo={catalogo} recetas={recetas} partidas={d.partidas} recienCreada={recienCreada === p.id} descuentoMax={descuentoMax}
                descripcionOcupada={!!vivo.ocupado(`p:${p.id}:descripcion`)}
                recetaAgregada={recetaAgregada?.partidaId === p.id ? recetaAgregada : null}
                lineaAcc={lineaAcc} contextoIA={() => [d.titulo.trim() && `Cotización: ${d.titulo.trim()}`, cliente && `Cliente: ${cliente.empresa || cliente.nombre_cliente}`].filter(Boolean).join('\n')}
                acciones={{
                  onCambiar: patch => setPartidas(ps => ps.map(x => (x.id === p.id ? { ...x, ...patch } : x))),
                  onTipo: t => cambiarTipo(p.id, t),
                  onQuitar: async () => {
                    const n = d.items.filter(l => l.partidaId === p.id).length;
                    if (n && !(await confirmar(`¿Quitar la partida «${p.nombre || 'sin nombre'}» con sus ${n} línea${n === 1 ? '' : 's'}?`))) return;
                    setD(x => ({ ...x, partidas: x.partidas.filter(y => y.id !== p.id), items: x.items.filter(l => l.partidaId !== p.id) }));
                  },
                  onMover: dir => setPartidas(ps => {
                    const de = ps.findIndex(x => x.id === p.id), a = de + dir;
                    if (de < 0 || a < 0 || a >= ps.length) return ps;
                    const out = [...ps]; [out[de], out[a]] = [out[a], out[de]]; return out;
                  }),
                  onCobrarMateriales: cobrar => setItems(items => {
                    const suyas = new Map(cobrarMateriales(items.filter(l => l.partidaId === p.id), cobrar).map(l => [l.id, l]));
                    return items.map(l => suyas.get(l.id) ?? l);
                  }),
                  onAgregarDebajo: t => agregarPartida(t, p.id),
                  onArticulo: (a, n) => agregarArticulo(p, a, n),
                  onFuera: (texto, n) => agregarLineas(p.id, [{ ...lineaFuera(texto, p.id), cantidad: n && n > 0 ? n : 1, ganancia: gananciaDesdeUtilidad(utilProyecto.material) }]),
                  onDuplicar: () => duplicarPartida(p),
                  onReceta: r => {
                    if (d.moneda === 'UF' && !(Number(d.valor_uf) > 0)) { warning('Está en UF: escribe el valor de la UF antes de agregar.'); return; }
                    setAsistente({ receta: r, partidaId: p.id });
                  },
                  onRecetaNueva: () => {
                    if (d.moneda === 'UF' && !(Number(d.valor_uf) > 0)) { warning('Está en UF: escribe el valor de la UF antes de agregar.'); return; }
                    setRecetaNuevaPara(p.id);
                  },
                  onCargo: (texto, cargo) => agregarCargo(p.id, texto, cargo),
                  onDeshacerReceta: () => { if (recetaAgregada) { setItems(items => items.filter(l => !recetaAgregada.ids.includes(l.id))); setRecetaAgregada(null); } },
                  onTraslado: () => setTrasladoPara(p.id),
                  onManoObra: () => setManoObraPara(p.id),
                  onTrabajoHH: puede('hh.ver') || puede('hh.configurar') ? () => setTrabajoHHPara(p.id) : undefined,
                }} />
            ))}
            {sueltas.length > 0 && (
              <div style={{ border: '1px solid var(--border2)', borderLeft: '4px solid var(--muted)', borderRadius: 12, padding: '0.8rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                  <b style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>Líneas sin partida</b>
                  <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>De antes: salen con su precio en el PDF. Pásalas a una partida.</span>
                </div>
                {sueltas.map(l => (
                  <div key={l.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '0.4rem 0', borderTop: '1px solid var(--border2)', fontSize: 'var(--fs-md)' }}>
                    <span style={{ flex: 1, minWidth: 180, color: 'var(--text)' }}>{l.descripcion || 'Sin descripción'}</span>
                    <span style={{ color: 'var(--muted)' }}>{Number(l.cantidad).toLocaleString('es-CL')} {l.unidad} × {formatMonto(calc.lineas.get(l.id)?.precio, d.moneda, true)}</span>
                    <b style={{ width: 110, textAlign: 'right' }}>{formatMonto(calc.lineas.get(l.id)?.neto, d.moneda)}</b>
                    {editable && d.partidas.length > 0 && (
                      <select aria-label="Mover la línea a otra partida" className="input" style={{ width: 150, padding: '0.25rem' }} value="" onChange={e => e.target.value && lineaAcc.moverA(l.id, e.target.value)}>
                        <option value="">Pasar a…</option>
                        {d.partidas.map((p, i) => <option key={p.id} value={p.id}>{i + 1}. {p.nombre || 'Sin nombre'}</option>)}
                      </select>
                    )}
                    {editable && <button type="button" className="btn btn-ghost btn-xs" onClick={() => lineaAcc.quitar(l.id)} aria-label="Quitar">✕</button>}
                  </div>
                ))}
              </div>
            )}
            {editable && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <button className="btn btn-ghost" onClick={() => agregarPartida('instalacion')}><Plus size={14} /> Partida de instalación</button>
                <button className="btn btn-ghost" onClick={() => agregarPartida('venta')}><Plus size={14} /> Partida de venta</button>
                <button className="btn btn-ghost" onClick={() => agregarPartida('cargo')} title="Traslado, logística, viático… Se cobra tal cual: monto fijo o un % de la cotización"><Plus size={14} /> Cargo operacional</button>
                <button className="btn btn-primary" onClick={() => setModal('rapida')}><Zap size={14} /> Cotización rápida</button>
                <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>En una de instalación, cada producto trae su mano de obra; en una de venta, solo el producto; un cargo se cobra tal cual.</span>
              </div>
            )}
            <datalist id="unidades-de-item">{UNIDADES_ITEM.map(u => <option key={u} value={u} />)}</datalist>
          </section>

          {/* 7. Aclaraciones */}
          <BloquePlegable id="cot-bloque-aclaraciones" vivo="aclaraciones" titulo="Aclaraciones y garantías" resumen={textoPlano(d.aclaraciones).slice(0, 100) || 'Sin aclaraciones'}
            abierto={abierto.aclaraciones} onAlternar={() => setAbierto(a => ({ ...a, aclaraciones: !a.aclaraciones }))}>
            <span style={etiqueta}>Aclaraciones y garantías (las lee el cliente al final, antes de la firma)</span>
            <EditorFormato valor={d.aclaraciones} editable={editable && !vivo.ocupado('aclaraciones')} onCambiar={t => set({ aclaraciones: t })} alto={170} etiqueta="Aclaraciones y garantías"
              ia={{ tipo: 'aclaraciones', contexto: () => contextoIA() }}
              placeholder="La garantía de los equipos y de la mano de obra, lo que no incluye, los horarios, la forma de pago." />
            {editable && <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', margin: '6px 0 0' }}>
              Aquí se cambian solo para esta cotización. {plantillaActual ? `La plantilla «${plantillaActual.nombre}» trae las suyas al elegirla.` : '«Sin plantilla» trae las de los Ajustes.'} Los datos para transferir no van aquí: el PDF los imprime solos al final.
            </p>}
          </BloquePlegable>
        </div>
        {bloqueResumen}
      </div>

      {modal === 'levantamiento' && d.agendamiento_id && <DesdeLevantamiento agendaId={d.agendamiento_id} catalogo={catalogo} onInsertar={insertarLevantamiento} onClose={() => setModal(null)} />}
      {modal === 'planilla' && <ImportarPlanilla moneda={d.moneda} previsualizar={previsualizarIA} onInsertar={insertarPlanilla} onClose={() => setModal(null)} />}
      {modal === 'vamos' && analisis && (
        <VamosBien a={analisis} onCerrar={() => setModal(null)} onDelEquipo={editable ? ids => setItems(items => marcarDelEquipo(items, ids)) : null}>
          <GenteDelProyecto gente={d.gente} a={analisis} partidas={d.partidas} onAjustarHH={ajustarHH}
            editable={editable} seGuarda={fase47} onCambiar={gente => setD(x => ({ ...x, gente, items: marcarExternas(x.items, gente) }))} />
        </VamosBien>
      )}
      {modal === 'rapida' && (
        <CotizacionRapida catalogo={catalogo} moneda={d.moneda} valorUf={d.valor_uf} utilidades={utilProyecto} costos={costos}
          tituloInicial={d.titulo} tipoInicial={d.tipo_trabajo} onCerrar={() => setModal(null)}
          onCrear={rr => {
            setD(x => ({ ...x, titulo: x.titulo || rr.titulo, tipo_trabajo: x.tipo_trabajo || rr.tipo_trabajo,
              partidas: [...x.partidas, ...rr.partidas], items: [...x.items, ...comoSeCobra(rr.items, x.items)] }));
            setModal(null);
            success('Partidas creadas: ajústalas como cualquier otra');
          }} />
      )}
      {modal === 'ia' && <CotizarIAConversa moneda={d.moneda} catalogo={catalogo} recetas={recetas} previsualizar={previsualizarIA} onInsertar={insertarConversa} onClose={cerrarIA} guardarComo={id || (informeInicial ? `informe-${informeInicial}` : 'nueva')} informe={desdeInforme}
        contexto={[d.titulo?.trim(), textoPlano(d.descripcion_general).trim()].filter(Boolean).join('. ').slice(0, 1500)} />}
      {(modal === 'revisar' || modal === 'reenviar') && cot && (
        <RevisarYEnviar avisos={modal === 'reenviar' ? [] : avisos} reenvio={modal === 'reenviar'}
          para={contacto?.email || cliente?.email || ''} telefono={contacto?.telefono || cliente?.telefono || ''}
          mensajeWhatsapp={mensajeEscrito(ajustes?.mensaje_whatsapp || 'Hola {cliente}, te envío la cotización {numero}: {titulo}, por {total}. Puedes verla y aceptarla aquí: {enlace}')}
          asunto={mensajeEscrito(ajustes?.asunto_correo || 'Cotización {numero} · {empresa}')}
          mensajeCorreo={mensajeEscrito(ajustes?.mensaje_correo || 'Hola {cliente}:\n\nTe envío la cotización {numero}: {titulo}, por {total}. Puedes verla y responder aquí: {enlace}\n\n{vendedor}')}
          onIrA={irA} onCerrar={() => setModal(null)} onEnviar={enviar} />
      )}
      {modal === 'aprobar' && cot && <AprobarModal cot={d} vencida={vencida} plan={planDe(d)} onCerrar={() => setModal(null)} onListo={() => { success('Aprobada: nació su orden de trabajo'); recargar(); }} />}
      {modal === 'rechazar' && cot && <RechazarModal cot={d} onCerrar={() => setModal(null)} onListo={() => { success('Marcada como rechazada'); recargar(); }} />}
      {modal === 'historial' && cot && <HistorialModal cot={d} onCerrar={() => setModal(null)} />}
      {modal === 'volver' && cot && (
        <PedirMotivo titulo="Volver a borrador" accion="Volver a borrador" onCerrar={() => setModal(null)}
          ayuda={`Queda como «Revisión ${d.revision + 1}» para corregirla y volver a enviarla. El PDF que el cliente ya tiene queda guardado en los envíos.`}
          onConfirmar={async m => { try { await cotizadorService.volverABorrador(cot.id, m); success(`Revisión ${d.revision + 1} en borrador`); await recargar(); } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo'); } }} />
      )}
      {modal === 'anular' && cot && (
        <PedirMotivo titulo={`Anular ${folioDe(cot.folio)}`} accion="Anular" peligro onCerrar={() => setModal(null)}
          ayuda="Queda Anulada y no vuelve; conserva su N°. Para cotizar de nuevo, clónala."
          onConfirmar={async m => { try { await cotizadorService.anular(cot.id, m); success('Cotización anulada'); await recargar(); } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo'); } }} />
      )}
      {trasladoPara && (
        <TrasladoModal valorKm={costos.valorKm} valorHora={modeloCostos?.tarifaEquilibrio || Number(ajustes?.costo_hora) || 8000} onCerrar={() => setTrasladoPara(null)} onAgregar={t => {
          if (d.moneda === 'UF' && !(Number(d.valor_uf) > 0)) { warning('Está en UF: escribe el valor de la UF antes de agregar.'); return; }
          agregarLineas(trasladoPara, [{
            id: nuevoId(), partidaId: trasladoPara, descripcion: t.descripcion,
            categoria: 'operacion', unidad: 'visita', cantidad: t.visitas, costo: aMoneda(t.porVisita, d.moneda, d.valor_uf, true),
            imprevistos: 0, margen: 0, precio: 0, iva: IVA, descuento: 0, fuera: true, ganancia: 0,
          }]);
          setTrasladoPara(null);
          success('Traslado agregado');
        }} />
      )}
      {manoObraPara && (
        <ManoDeObraModal costos={costos} destino={{ partidaId: manoObraPara, moneda: d.moneda, valorUf: d.valor_uf }} utilidad={utilProyecto.mano_obra}
          conOperacion={d.items.some(l => l.categoria === 'operacion')} onCerrar={() => setManoObraPara(null)} onAgregar={({ lineas, operacion }) => {
            if (d.moneda === 'UF' && !(Number(d.valor_uf) > 0)) { warning('Está en UF: escribe el valor de la UF antes de agregar.'); return; }
            agregarLineas(manoObraPara, lineas);
            if (operacion) {
              // Los gastos de terreno van aparte, en los cargos (se cobran tal cual).
              const cargos: PartidaCot = d.partidas.find(p => p.tipo === 'cargo') ?? { id: nuevoId(), nombre: 'Cargos operacionales', cantidad: 1, unidad: 'global', tipo: 'cargo' };
              setPartidas(ps => (ps.some(p => p.id === cargos.id) ? ps : [...ps, cargos]));
              agregarLineas(cargos.id, [lineaDeOperacion(operacion.dias, operacion.porDia, { partidaId: cargos.id, moneda: d.moneda, valorUf: d.valor_uf })]);
            }
            setManoObraPara(null);
            success(operacion ? 'Mano de obra y gastos de terreno agregados' : 'Mano de obra agregada');
          }} />
      )}
      {trabajoHHPara && (
        <TrabajoHH miId={perfil?.id ?? null} onCerrar={() => setTrabajoHHPara(null)} onAgregar={({ costo, ...t }) => {
          if (d.moneda === 'UF' && !(Number(d.valor_uf) > 0)) { warning('Está en UF: escribe el valor de la UF antes de agregar.'); return; }
          agregarLineas(trabajoHHPara, [{ ...lineaFuera(t.descripcion, trabajoHHPara), ...t, costo: aMoneda(costo, d.moneda, d.valor_uf, true) }]);
          setTrabajoHHPara(null);
          success('Trabajo agregado');
        }} />
      )}
      {recetaNuevaPara && (
        <EditorReceta receta={null} catalogo={catalogo} puedeGuardar={puede('biblioteca.editar')}
          onCerrar={() => setRecetaNuevaPara(null)}
          onUsarAqui={r => { setAsistente({ receta: r, partidaId: recetaNuevaPara }); setRecetaNuevaPara(null); }}
          onGuardada={async id => {
            const pid = recetaNuevaPara;
            setRecetaNuevaPara(null);
            const lista = await recetasCotService.listar().catch(() => recetas);
            setRecetas(lista);
            const r = lista.find(x => x.id === id);
            if (r) setAsistente({ receta: r, partidaId: pid });
          }} />
      )}
      {asistente && (
        <AsistenteReceta receta={asistente.receta} partida={d.partidas.find(p => p.id === asistente.partidaId)!} catalogo={catMap}
          moneda={d.moneda} valorUf={d.valor_uf} recordadas={recordadas.current.get(asistente.receta.id)}
          onAgregar={agregarReceta} onCerrar={() => setAsistente(null)} />
      )}
    </div>
  );
}

function EstadoActual({ d, envios, equipo, onAbrir }: { d: CotizacionDoc; envios: EnvioCot[]; equipo: Record<string, Vendedor>; onAbrir: (path: string) => void }) {
  const enlace = d.token_publico ? linkPublico(d.token_publico) : null;
  // Fase 16: cuántas veces abrió el enlace el cliente, y la última.
  const [aperturas, setAperturas] = useState<{ n: number; ultima: string | null } | null>(null);
  useEffect(() => {
    if (!d.vista_at) return;
    supabase.from('cotizacion_aperturas').select('created_at', { count: 'exact' }).eq('cotizacion_id', d.id).order('created_at', { ascending: false }).limit(1)
      .then(({ data, count, error }) => { if (!error) setAperturas({ n: count || 0, ultima: (data?.[0] as { created_at: string } | undefined)?.created_at || null }); });
  }, [d.id, d.vista_at]);
  return (
    <div className="panel-y" style={{ padding: '0.8rem 1rem', marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem 1.2rem' }}>
        {d.enviada_at && <span><span style={{ color: 'var(--muted)' }}>Enviada:</span> {new Date(d.enviada_at).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' })}</span>}
        {d.vista_at && <span><span style={{ color: 'var(--muted)' }}>El cliente la abrió:</span> {formatDate(d.vista_at)}
          {aperturas && aperturas.n > 1 && aperturas.ultima && <span style={{ color: 'var(--info)' }}> · {aperturas.n} veces, la última el {new Date(aperturas.ultima).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })}</span>}</span>}
        {d.valida_hasta && <span><span style={{ color: 'var(--muted)' }}>Válida hasta:</span> {formatDate(d.valida_hasta)}</span>}
        {d.estado === 'Aprobada' && <span style={{ color: 'var(--success)' }}>Aprobada{d.revision_aprobada !== null && d.revision_aprobada !== undefined ? ` (revisión ${d.revision_aprobada})` : ''}{d.aprobada_como ? `: ${d.aprobada_como}` : d.respondida_por ? `: ${d.respondida_por} en línea` : ''}</span>}
        {d.estado === 'Rechazada' && <span style={{ color: 'var(--danger)' }}>Rechazada: {d.motivo_perdida}{d.motivo_perdida_nota ? ` · ${d.motivo_perdida_nota}` : ''}</span>}
        {d.estado === 'Anulada' && <span style={{ color: 'var(--muted)' }}>Anulada: {d.motivo_anulacion}</span>}
        {d.documento_respuesta && <button type="button" onClick={() => onAbrir(d.documento_respuesta!)} style={{ background: 'none', border: 'none', color: 'var(--y)', textDecoration: 'underline', cursor: 'pointer' }}>Ver correo u OC del cliente</button>}
      </div>
      {enlace && d.estado === 'Enviada' && (
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
          <Link2 size={13} /> <a href={enlace} target="_blank" rel="noopener noreferrer">{enlace}</a>
        </span>
      )}
      {envios.length > 0 && (
        <details>
          <summary style={{ cursor: 'pointer', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>Envíos ({envios.length})</summary>
          {envios.map(e => (
            <div key={e.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 'var(--fs-sm)', padding: '0.3rem 0', borderTop: '1px solid var(--border2)' }}>
              <span>Revisión {e.revision}{e.es_reenvio ? ' · reenvío' : ''}</span>
              <span style={{ color: 'var(--muted)' }}>{e.canal}{e.para ? ` a ${e.para}` : ''}</span>
              <span style={{ color: 'var(--muted)' }}>{new Date(e.created_at).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })}{e.enviada_por && equipo[e.enviada_por] ? ` · ${equipo[e.enviada_por].nombre}` : ''}</span>
              {e.pdf_path && <button type="button" onClick={() => onAbrir(e.pdf_path!)} style={{ background: 'none', border: 'none', color: 'var(--y)', textDecoration: 'underline', cursor: 'pointer', fontSize: 'var(--fs-sm)' }}>PDF que recibió</button>}
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

function EditorSecciones({ secciones, editable, puedeAgregar, tituloCot, onCambiar, contextoIA, ocupada }: {
  secciones: Seccion[]; editable: boolean; puedeAgregar: boolean; tituloCot: string; onCambiar: (f: (s: Seccion[]) => Seccion[]) => void;
  contextoIA?: () => string;
  /** Otra persona está escribiendo esa sección (en vivo): su texto espera. */
  ocupada: (clave: string) => boolean;
}) {
  const cambiar = (clave: string, patch: Partial<Seccion>) => onCambiar(ss => ss.map(s => (s.clave === clave ? { ...s, ...patch } : s)));
  const mover = (i: number, dir: -1 | 1) => onCambiar(ss => {
    const j = i + dir;
    if (j < 0 || j >= ss.length || ss[j].tipo === 'portada' || ss[i].tipo === 'portada') return ss;
    const out = [...ss]; [out[i], out[j]] = [out[j], out[i]]; return out;
  });
  const conPortada = secciones[0]?.tipo === 'portada';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {secciones.map((s, i) => (
        <div key={s.clave} data-vivo={`s:${s.clave}`} style={{ border: '1px solid var(--border2)', borderRadius: 10, padding: '0.7rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span className="badge" style={{ background: 'var(--bg3)', color: 'var(--muted)' }}>{s.tipo === 'portada' ? 'Portada' : `Sección ${conPortada ? i : i + 1}`}</span>
            <input aria-label="Título de la sección" className="input" disabled={!editable} value={s.titulo} onChange={e => cambiar(s.clave, { titulo: e.target.value })}
              placeholder={s.tipo === 'portada' ? `Vacío: «${tituloCot || 'el título de la cotización'}»` : 'Título de la sección'} style={{ flex: 1 }} />
            {editable && s.tipo !== 'portada' && <>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => mover(i, -1)} disabled={i === 0 || (conPortada && i === 1)}>↑</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => mover(i, 1)} disabled={i === secciones.length - 1}>↓</button>
            </>}
            {editable && <button type="button" className="btn btn-ghost btn-xs" onClick={() => onCambiar(ss => ss.filter(x => x.clave !== s.clave))} aria-label="Quitar">✕</button>}
          </div>
          {s.tipo === 'portada' && <input aria-label="Subtítulo de la portada" className="input" disabled={!editable} value={s.subtitulo || ''} onChange={e => cambiar(s.clave, { subtitulo: e.target.value })} placeholder="Subtítulo (opcional)" />}
          <EditorFormato valor={s.texto} editable={editable && !ocupada(s.clave)} onCambiar={t => cambiar(s.clave, { texto: t })} alto={s.tipo === 'portada' ? 60 : 100}
            etiqueta={s.titulo || 'Texto de la sección'}
            ia={{ tipo: s.tipo === 'portada' ? 'portada' : 'presentacion',
              contexto: () => [s.tipo !== 'portada' && `Sección: ${s.titulo || 'sin título'}`, s.tipo === 'portada' && s.subtitulo && `Subtítulo de la portada: ${s.subtitulo}`, contextoIA?.()].filter(Boolean).join('\n') }}
            placeholder={s.tipo === 'portada' ? 'Texto de la portada (opcional)' : 'Quiénes somos, el alcance, la metodología, la experiencia…'} />
          {s.tipo !== 'portada' && (
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 'var(--fs-sm)', color: 'var(--text)' }}>
              <input type="checkbox" disabled={!editable} checked={!!s.hoja_nueva} onChange={e => cambiar(s.clave, { hoja_nueva: e.target.checked })} style={{ accentColor: 'var(--y-brand)' }} /> Empieza en una hoja nueva
            </label>
          )}
        </div>
      ))}
      {editable && puedeAgregar && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!conPortada && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCambiar(ss => [{ clave: nuevoId(), tipo: 'portada', titulo: '', subtitulo: '', texto: '' }, ...ss])}><Plus size={13} /> Portada</button>}
          {secciones.length < 21 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCambiar(ss => [...ss, { clave: nuevoId(), tipo: 'texto', titulo: '', texto: '', hoja_nueva: false }])}><Plus size={13} /> Sección</button>}
        </div>
      )}
    </div>
  );
}
