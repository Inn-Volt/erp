# Auditoría InnVolt ERP — diciembre 2026

**Etapa 0 del programa «Cotizar con los costos de la empresa».** Es solo lectura: no se cambió nada del código ni de la base. Este archivo es lo único nuevo.

- **Revisado:** `main` en el commit `99088b9` (10-12-2026), con las fases 1 a 25 en producción.
- **Cómo se revisó:** leyendo el código y corriendo las cuatro revisiones de calidad. No se pudo recorrer la app con sesión, así que los clics y lo que se ve en el celular son estimaciones hechas desde el código.
- **Prioridad:** **alta** = afecta el precio o el dinero, o bloquea el programa; **media** = confunde o hace perder tiempo; **baja** = orden o pulido.

---

## Resumen en 10 líneas

1. **Lint, tipos, 125 pruebas y build pasan.** La base técnica está sana para construir encima.
2. **El costo de una misma persona aparece en 8 lugares**, no en 4 o 5. Para un socio con líquido de $1.000.000, la app usa hoy $0, $6.555, $7.500, $8.000, $9.643 o $15.700 la hora, según la pantalla (sección 3).
3. **El margen y la ganancia están mezclados en dos lugares**: el piso de la Calculadora HH y la «ganancia» de las familias de la Biblioteca. El cotizador, la Utilidad y las recetas sí usan margen (sección 4).
4. **Hay riesgo real de cobrar dos veces los sueldos.** Los gastos sugeridos de Utilidad traen «Sueldos fijos» y «Leyes sociales» (`lib/cotizador/utilidad.ts:38`).
5. **Una línea de mano de obra no dice de quién son las horas ni cuántas son** (`Linea`, `lib/cotizador/tipos.ts`).
6. **«Antes de enviar» no revisa la operación, el piso ni la utilidad objetivo.** Solo avisa «bajo el costo» (`lib/cotizador/revision.ts:45`).
7. **Los socios salen «sin línea» en el análisis por una razón concreta.** Las líneas del presupuesto nacen sin persona (`lib/anteproyecto.ts:58`) y la línea es opcional al registrar (`RegistrarTrabajo.tsx:70`).
8. **Faltan tres cosas que el programa necesita:** no hay cierre de trabajo, ni vista del mes, ni F29 con PPM y retenciones.
9. **Contradicciones con el prompt:** cinco, ninguna grave (sección «a»). La más importante: `ganancia_deseada` ya significa otra cosa, y las tarifas no se pueden leer desde el cotizador sin exponer los sueldos.
10. **Propuesta:** guardar en la fase 26 una «foto» del modelo de costos, para que el cotizador use las tarifas sin ver los sueldos. También unificar los tres «tipos de trabajo» que ya existen (sección «b»).

---

## 1. Mapa general

**Rutas** (`app/(dashboard)`, 31 pantallas):
- **Inicio:** `inicio`, `dashboard`.
- **Comercial:** `solicitudes`, `agenda`, `visita/[id]`, `cotizador`, `cotizador/historial`, `cotizador/plantillas`, `cotizador/ajustes`, `cotizador/utilidad`, `clientes`, `calculo-hh`.
- **Seguimiento:** `trabajos`, `proyectos`, `proyectos/[id]`, `tareas`.
- **Apagadas:** `ordenes`, `ordenes/[id]`, `mis-ot`, `bodega`, `personas`.
- **Finanzas:** `facturacion` (Cobranza), `gastos`, `compras`, `equipo`, `contabilidad`.
- **Mi empresa:** `biblioteca`, `usuarios`, `roles`, `plantillas-informe`, `auditoria`, `configuracion`, `mi-cuenta`.

**Fuera del panel:** el enlace público `/c/[token]`, `login`, `restablecer` y 24 rutas `/api`.

**Menú** (`components/AppShell.tsx:46-88`):

| Grupo | Ítems |
|---|---|
| Inicio | Mi día · Dashboard |
| Comercial | Solicitudes · Agenda y visitas · Cotizaciones (Nueva cotización, Plantillas, Ajustes y Utilidad cuelgan de ella) · Clientes · Calculadora HH |
| Seguimiento | Trabajos · Proyectos · Tareas |
| Finanzas | Cobranza · Gastos y anticipos · Compras a proveedores · **Equipo y costos** (`gastos.aprobar` o `configuracion.gestionar`) · Contabilidad e IVA |
| Mi empresa | Biblioteca · Usuarios · Roles · Plantillas de informe · Auditoría · Configuración |

**Módulos apagados** (`lib/modulos.ts:12`): `bodega`, `personas` y `ot`. Siguen en el menú con `modulo:` para encenderlos sin tocarlo.

**Permisos** (`lib/permisos.ts`): 4 áreas y 20 módulos. Las plantillas de rol son `admin` (`*`), `comercial`, `administrativo`, `tecnico` y `solo_lectura` (`:126-141`). El programa puede usar estos permisos sin crear otros nuevos:
- `gastos.aprobar` y `configuracion.gestionar`, para quien ve los sueldos (Equipo y costos);
- `cotizaciones.ver_costos`, para quien ve los costos al cotizar;
- `dashboard.ver`, para el tablero;
- `facturacion.ver` y `facturacion.gestionar`, para la cobranza.

**Fases SQL:** hay 25 archivos de fase, más el esquema, las solicitudes, la agenda y las mejoras comerciales. Tienen marca en `lib/fases.ts` las fases **15, 17, 19, 20, 24 y 25**. Las fases 21, 22 y 23 no tienen marca a propósito: son requisito (`lib/fases.ts:21`). **Media:** no hay una lista escrita del orden en que se corren los SQL. El README habla de otro proyecto (ver 8).

---

## 2. Flujo comercial completo

| Paso | Dónde | Qué pasa | Observación |
|---|---|---|---|
| Solicitud | `/solicitudes` | Llega (formulario o a mano; la IA ordena el texto en `/api/solicitudes-ia`) | Bien |
| Visita y levantamiento | `/agenda` → `/visita/[id]` | Formulario de levantamiento (fase 11), con «Tipo de trabajo» propio (`supabase_fase11_levantamientos.sql:77`) | **Media:** su «Tipo de trabajo» (Instalación nueva, Ampliación…) no es el mismo de la Calculadora HH (Electricidad, CCTV…) |
| Anteproyecto (opcional) | `/calculo-hh` | Trabajos tipo × persona × horas → «Pasar al cotizador» (`lib/hh/aCotizacion.ts`) | **Media:** los materiales entran como **una sola línea «Materiales»**, sin detalle (`aCotizacion.ts:73`) |
| Cotización | `/cotizador` | Partidas, catálogo, recetas, cuadrilla, traslado, IA, planilla, levantamiento, forma de pago | Ver los caminos abajo |
| Revisar y enviar | Modal en el editor | Avisos rojo y ámbar (`lib/cotizador/revision.ts`) y aprobación del gerente (fase 15) | **Alta para el programa:** no revisa la operación, el piso ni la utilidad objetivo |
| Aprobación | El cliente en `/c/[token]` o a mano en el modal | Primer pago, plan de cobro (fase 24) y presupuesto de ejecución (fase 21) | Bien |
| Trabajo | Panel en la cotización aprobada | Iniciar (pide el anticipo según los abonos, fase 25) y terminar | Bien |
| Costos reales | Análisis de proyecto | Compras (con lectura por IA), gastos rendidos y mano de obra (interno, externo, líquido) | Ver 6 |
| Cobranza | `/facturacion` | Abonos libres, saldo, plan como guía, IVA y PPM (fase 25) | Recién hecho |
| Contabilidad | `/contabilidad` | Libro de ventas y de compras, IVA estimado «sin PPM ni retenciones» (`contabilidad/page.tsx:7,128`) | **Alta para la fase 28** |

**Cuántas acciones toma cotizar un trabajo típico** (tablero + canalización + TE1, unas 12 líneas). Son estimaciones desde el código y hay que medirlas con sesión:

| Camino | Acciones aprox. | Pantallas | Comentario |
|---|---|---|---|
| A. Cotizador desde cero, con el catálogo | ~50: unos 15 clics, más 12 búsquedas y cantidades, más cuadrilla (3), traslado (3) y enviar (2) | 1 | El más completo y el más lento. Cada línea se busca a mano |
| B. Con recetas (si existen para tablero y canalización) | ~30: unas 7 por receta, más cliente, título y envío | 1 | El más rápido con precios del catálogo, **pero depende de que existan recetas** |
| C. Calculadora HH → cotizador | ~30: unas 7 por trabajo tipo, más materiales, pasar y cliente | 2 | Precio por hora claro. Los materiales quedan en una sola línea |
| D. «Cotizar con IA» | ~8, más la revisión línea por línea | 1 | El más corto. Hay que revisar los precios y necesita el permiso de IA y la API |
| E. «Desde el levantamiento» | +1 clic | 1 | Solo si viene de una visita (`d.agendamiento_id`, `EditorCotizacion.tsx:1036`). Trae antecedentes, no precios |
| F. «Importar planilla» | ~4 | 1 | Si ya se tiene el Excel con columnas |

**Conclusión:** el camino rápido existe, pero está repartido en cuatro herramientas que no comparten el costo de las personas. Ninguna dice si el precio cubre la empresa. La «Cotización rápida» de la fase 27 tiene sentido si **reutiliza** recetas, catálogo y cuadrilla, en vez de ser un quinto camino.

---

## 3. Costos de las personas (hallazgo 4.1: confirmado y ampliado)

**Dato → dónde se escribe → dónde se usa**

| # | Dato | Dónde se escribe | Dónde se usa |
|---|---|---|---|
| 1 | Ficha del interno: líquido, AFP, salud, cesantía, otros, aportes, días y horas del mes, colación, movilización (`trabajadores`, fase 20) | Equipo y costos | Costo del día al registrar mano de obra (`trabajador_costo_dia`, `mano_obra_reglas`) y en el análisis. **No llega al cotizador** |
| 2 | Externo: valor de la jornada y si da boleta de honorarios (`trabajadores`) | Equipo y costos | Costo al registrar (`costoExterno`, `lib/manoObra.ts:51`) |
| 3 | `ajustes_cotizacion.costo_hora` (fase 15; por omisión **0**, sugiere «Ej.: 9.500») | Ajustes del cotizador (`cotizador/ajustes/page.tsx:104`) | Las «horas de antes» (`horas_trabajo`) y el valor inicial de la Cuadrilla y del Traslado |
| 4 | `costos_hora` por usuario (fase 15) | **Ninguna pantalla:** no hay código que la escriba | Respaldo de las «horas de antes» (`supabase_fase15_revision.sql:433`). Es un dato muerto |
| 5 | `hh_cargos.sueldo_mercado_clp` y `hh_parametros` (140 h, factor 1,35, gastos generales 25 %, utilidad mínima 30 %) | Calculadora HH → Cargos y Ajustes | El piso de cada cargo (`lib/hh/calculo.ts:90`) y el costo de las líneas que pasan al cotizador (`costoHoraCLP`, `:241`) |
| 6 | Tarifa propia de cada persona en UF (`hh_persona_cargos`) | Calculadora HH → Equipo | El precio de sus horas en la calculadora |
| 7 | Costo del día del técnico y del ayudante en la Cuadrilla | **Guardado en el navegador** (`CalculadoraCuadrilla.tsx:18-24`) | La línea «Mano de obra por cuadrilla» del cotizador |
| 8 | Valor de la hora de viaje en el Traslado | **Guardado en el navegador** (`TrasladoModal.tsx:29,37`) | La línea de traslado |
| 9 | Gastos fijos, ventas del mes y ganancia deseada (`estructura_costos`, fase 13) | Utilidad | La utilidad recomendada (`lib/cotizador/utilidad.ts:43`). **Puede traer los sueldos** como gasto fijo |
| 10 | Artículos de mano de obra de la Biblioteca (costo por unidad y ganancia de la familia) | Biblioteca | La mano de obra ligada a cada material del catálogo (`lib/cotizador/calculo.ts:340`) |

**La hora de una misma persona según cada pantalla.** Persona de ejemplo: líquido $1.000.000, AFP 11,5 %, salud 7 %, cesantía 0,6 %, aportes 5 %, 22 días y 9 h:

| Pantalla | Cuenta | La hora vale |
|---|---|---|
| Equipo y costos | bruto $1.236.094 × 1,05 ÷ 22 ÷ 9 | **$6.555** (hora trabajada: 198 h al mes) |
| Ajustes del cotizador | lo que se escriba (por omisión 0) | **$0** |
| Cuadrilla (la primera vez) | `costo_hora` × 8, o 7.500 × 8 | **$7.500** (ayudante $5.000) |
| Traslado | `costo_hora`, o 8.000 | **$8.000** |
| Calculadora HH (costo), si el «sueldo de mercado» es el líquido | 1.000.000 × 1,35 ÷ 140 | **$9.643** |
| Calculadora HH (costo), si es el bruto | 1.236.094 × 1,35 ÷ 140 | **$11.919** |
| Calculadora HH (piso), con el líquido | 9.643 × 1,25 × 1,30 | **$15.700** |
| Calculadora HH (piso), con el bruto | 11.919 × 1,25 × 1,30 | **$19.400** |
| Fase 26 propuesta (costo por hora facturable, sin gastos fijos) | 1.297.899 ÷ 120 | **$10.816** |
| Fase 26 propuesta (equilibrio y mínima, 2 socios y $400.000 de fijos) | 2.995.798 ÷ 240 y ÷ 0,8 | **$12.482 y $15.700** |

**Alta.** Además, el campo «sueldo de mercado» de HH no dice si es líquido o bruto (`supabase_fase23_calculo_hh.sql:69`), y cambia el piso en un 24 %.

**Riesgo de cobrar dos veces (hallazgo 4.3): confirmado. Alta.** `GASTOS_SUGERIDOS` trae «Sueldos fijos (administración y técnicos que no se cobran como mano de obra)» y «Leyes sociales e imposiciones» (`lib/cotizador/utilidad.ts:38`). El texto ya advierte «que no se cobran como mano de obra», pero nada lo controla.

---

## 4. Fórmulas: margen vs ganancia (hallazgo 4.2: confirmado, con un caso más)

| Lugar | Cómo calcula | Ejemplo | Margen real sobre el precio |
|---|---|---|---|
| **Cotizador** (`utilidad.ts:25-31`) | Margen: precio = costo ÷ (1 − u). La línea guarda la «ganancia» equivalente | Mano de obra 48 %: costo $60.000 → $115.385 | **48 %** ✓ |
| **Utilidad** (`utilidad.ts:43`) | Margen: % de gastos sobre ventas + ganancia deseada | Gastos $400.000 de ventas $3.000.000 = 13,3 %, + 10 = **23,3 %** | ✓ (pero `ganancia_deseada` es un % de las ventas, aunque se llame «ganancia») |
| **Recetas** (`lib/cotizador/recetas.ts`) | Usan el precio del catálogo | — | Igual que la Biblioteca |
| **Biblioteca, familias** (`supabase_fase4_cotizador_tecapp.sql:114`) | Ganancia: precio = costo × (1 + ganancia de la familia) | Costo $10.000 con 40 % → $14.000 | **28,6 %**. El cotizador lo muestra bien (28,6 %), pero quien escribe «40» en la familia puede creer que es margen |
| **Calculadora HH, piso** (`lib/hh/calculo.ts:93`) | Ganancia sobre ganancia: costo × (1 + gastos generales) × (1 + utilidad mínima) | Costo $9.643 → × 1,25 = $12.054 → × 1,30 = **$15.670 → $15.700** | **23,1 %**, no 30 %. Con margen sería 12.054 ÷ 0,7 = **$17.200** |
| **Anteproyecto → cotizador** (`aCotizacion.ts:48-50`) | El precio viene de HH; la ganancia se deduce del costo | — | Coherente |

**Alta.** Hay dos convenciones a la vista del usuario: HH y la Biblioteca. La tabla completa por cargo (piso actual vs piso con margen) va en el plan de la fase 26, como pide el prompt.

---

## 5. IVA y exentos

- **Cómo queda exenta una línea:** cada línea tiene `iva` (19 o 0). La casilla «Lleva IVA» está en la tarjeta de la línea (`TarjetaPartida.tsx:600-601`). **Las líneas nuevas entran con IVA 19 %**: del catálogo (`calculo.ts:339`) y fuera de él (`calculo.ts:360`). Confirmado.
- **IV-0080:** en el fixture todas las líneas van con `iva: 0` (`tests/unit/fixture_iv0080.ts:8`), o sea, exenta porque no se facturaba. Efecto en la app:
  - el análisis muestra «Total cotización … sin IVA»;
  - la cobranza no descuenta IVA de los abonos;
  - el libro de ventas la cuenta exenta.
- **Qué hace `facturacion_activa` hoy** (fase 25): solo decide si aprobar o terminar crea cobros en «Por facturar» y si se ve la pestaña Facturas (`supabase_fase25_cobranza.sql`, sección 4). **No cambia el IVA de las líneas ni avisa de los exentos.** Media para la fase 28.
- **Qué falta en `faltantesDTE()`** (`lib/dte.ts:22-37`). Hoy revisa el RUT, giro, dirección, actividad y comuna del emisor; el RUT, razón social, giro, dirección y comuna del cliente; total > 0; y que una exenta (34) no lleve IVA. **No revisa:**
  1. una factura 33 con **todo exento** (IVA 0), que debería ser 34;
  2. que neto + exento + IVA sumen el total;
  3. el largo máximo de los campos que pide el SII (por ejemplo, el giro del receptor);
  4. que el servicio esté configurado (eso lo hace `EstadoDTE` aparte, en `FacturaElectronica.tsx`).

  Media.

---

## 6. Análisis de proyecto

- **Cómo se clasifican los movimientos:** `movimientos()` (`lib/controlProyecto.ts`) junta los gastos rendidos, las compras (con factura cuenta el neto; con boleta, el total), la mano de obra y las horas de antes. Después, `analizar()` (`lib/analisisProyecto.ts:126-150`) asigna cada movimiento a **una** línea, en este orden:
  1. la línea que trae el registro o el detalle de la boleta;
  2. mano de obra sin línea: la línea de **esa persona**, en esa partida y del mismo tipo;
  3. operación sin línea: la línea de operación de su partida;
  4. si no calza nada, queda **«sin línea»**.
- **Por qué los socios quedan «sin línea» (hallazgo 4.6): confirmado.** Hay tres causas:
  - **(a)** el presupuesto nace de la cotización con `trabajador_id: null` en todas las líneas (`lib/anteproyecto.ts:58`), así que el paso 2 nunca calza;
  - **(b)** al registrar, la línea es opcional y solo se sugiere si hay una sola (`RegistrarTrabajo.tsx:70,114`);
  - **(c)** las horas de antes y «Mis horas» no traen línea.

  **Alta para la fase 29.**
- **Cómo se proyecta el margen:** venta − Σ por partida del **mayor** entre lo presupuestado y lo gastado (`analisisProyecto.ts:8`). Es prudente, pero:
  - si lo propio se presupuesta a la tarifa de equilibrio y se registra al costo del día, siempre saldrá «bajo presupuesto». Es el riesgo que el prompt anticipa;
  - el pago líquido a un socio hoy cuenta como **costo**, no como «lo que le queda al socio».
- **Hoy no existe** una cifra de «cuánto quedó por hora de socio» ni un cierre del trabajo (no hay tabla de cierres). Confirmado (hallazgos 4.6 y 4.7).

---

## 7. Calidad visual y uso

**Revisado desde el código.** Hay que confirmarlo en pantalla con sesión.

| # | Qué | Dónde | Prioridad |
|---|---|---|---|
| 1 | El editor de cotización tiene 1.594 líneas y 139 estilos en línea. Es difícil de mantener y cualquier cambio arriesga regresiones | `components/cotizador/EditorCotizacion.tsx` | Media |
| 2 | La columna del resumen solo aparece desde 1.200 px. Se hace con un `<style>` en línea con `!important`. En tablet o notebook chico, el resumen queda abajo y se depende del botón flotante | `EditorCotizacion.tsx:1136-1137` | Media |
| 3 | La tarjeta de partida tiene 751 líneas y 113 estilos en línea, con una grilla de columnas fijas (100 px y 120 px) | `TarjetaPartida.tsx:206` | Baja (cabe en 380 px) |
| 4 | Hay 2.990 estilos en línea contra 2.317 `className` en toda la app. Los que más tienen: Solicitudes (124), Clientes (104), Agenda (91) y el enlace público (88) | Varios | Media (el prompt pide clases solo en lo nuevo) |
| 5 | Hay 217 colores escritos a mano (`'#16a34a'`, `'#dc2626'`…) en vez de las variables de `globals.css`. 15 archivos usan `'#111'` como texto sobre el amarillo, en vez de `var(--on-accent)` | Por ejemplo `TarjetaPartida.tsx:275`, `Facturas.tsx` (12) | Media (en modo oscuro se ve desigual) |
| 6 | Hay 54 diálogos nativos del navegador (`confirm`, `prompt`, `alert`) mezclados con modales propios (`PedirMotivo`). Ejemplo: «Fijar el próximo N°» usa `prompt()` | `cotizador/ajustes/page.tsx:68` y otros | Media |
| 7 | Las tablas del análisis se desplazan hacia el lado en el celular. Funciona, pero en 380 px es incómodo | `analisis/Resumen.tsx:34`, `Materiales.tsx:62`, `Personas.tsx:77`, `Operacion.tsx:46` | Media |
| 8 | Los estados de carga son un solo «skeleton» genérico por pantalla (dashboard, análisis, cotizador) y no hay mensajes de vacío en los KPI | `dashboard/page.tsx`, `AnalisisProyecto.tsx` | Baja |
| 9 | Hay tres taxonomías de «tipo de trabajo»: la del levantamiento, las categorías de HH y la que propone la fase 27 | `fase11:77`, `hh_trabajos_tipo.categoria` | Media (antes de la fase 27) |
| 10 | Los textos usan «ganancia» con dos significados: «ganancia deseada» en Utilidad es un % de las ventas, y «ganancia» de la familia es lo que se suma al costo | `utilidad/page.tsx`, Biblioteca | Media |

---

## 8. Robustez

- **Resultados de hoy** (`main` `99088b9`):
  - `npm run lint`: **sin problemas**;
  - `npx tsc --noEmit`: **sin errores**;
  - `npm test`: **125 de 125**;
  - `npm run build`: **completo, sin advertencias**, con 4 GB de memoria para Node. Este PC está justo de memoria; el CI también lo compila.
- **Errores tragados:** hay 30 `catch(() => {})` o `catch {}` en servicios y pantallas. La mayoría son a propósito (avisos opcionales), pero esconden fallas de red. Los servicios usan `lanzar(error)` o `if (error) throw` de forma pareja.
- **Sin pruebas, y deberían tenerlas** (para el programa):
  - `lib/dte.ts` (71 líneas, es dinero con el SII);
  - `lib/cotizador/utilidad.ts` (70);
  - `lib/cotizador/recetas.ts` (164);
  - `lib/cotizacionPublica.ts` (260, lo que ve el cliente);
  - `lib/permisos.ts` (191).
- **Orden del repo (hallazgo 4.10): confirmado.** Baja; solo es una propuesta:
  - `README.md` habla de «Next.js 15» y de «Cotizador»;
  - `eslint-config-next` está en 15.2.4 y `next` en 16.4.6;
  - `IA.txt`, `cotizador-iv.zip` e `innvolt V3.zip` están en la raíz y en git;
  - `docs/marca/Rediseño de logo InnVolt.zip` también es un binario en git.

---

## 9. Riesgos del programa (fases 26 a 31) y cómo evitarlos

| Riesgo | Fase | Cómo evitarlo |
|---|---|---|
| **Exponer los sueldos.** La tarifa sale de los sueldos (`trabajadores` solo la ven `gastos.aprobar` y `configuracion.gestionar`, `fase20:89`), pero el cotizador la necesita | 26–27 | Guardar una **foto del modelo** (tarifas, meta, sin sueldos) en `estructura_costos` al guardar Costos de la empresa, o una función como `trabajadores_para_registrar()` que entregue solo el total. Ver «b» |
| **Cambiar el sentido de `ganancia_deseada`** (hoy 10 % de las ventas, para la utilidad recomendada) | 26 | Usar una clave nueva, `estructura_costos.utilidad_objetivo`, y no reutilizar la otra |
| **Tocar `calcular()` o romper cotizaciones viejas** | 27 | Los campos nuevos de `Linea` son opcionales. Agregar una prueba de que IV-0080 da lo mismo ($3.903.591) |
| **Regresiones al sacar el resumen del editor** | 27 | Mover el bloque sin cambiarlo. Prueba visual con y sin «Ver costos», y en 380 y 1.280 px |
| **Las pruebas SQL vuelven a correr los archivos de fases viejas** (`\i`) y pisan las funciones redefinidas después (pasó en las fases 24 y 25) | Todas | Cada `pruebas_faseNN.sql` corre su propio archivo al inicio, como en las fases 24 y 25 |
| **Lo propio siempre sale «bajo presupuesto»** | 29 | Comparar lo propio en horas, no en pesos, como sugiere el prompt |
| **Los socios pagados por día cuentan como costo** | 29 | La marca `facturable` decide; el pago líquido no se resta como costo externo |
| **Cuadrilla y Traslado guardados en el navegador** | 26 | Precargar desde Equipo y dejar el navegador solo como respaldo |
| **Tablero pesado:** recalcular cada cotización (`items` en JSON) en el navegador | 30 | Usar `cotizacion_resultado` y lo ya guardado. Recalcular solo lo del mes |
| **El aporte del empleador cambia con la reforma de pensiones (gradual desde 2025)** | 26 | Ya es un % editable (`aportes_pct`); hay que confirmarlo con el contador |

---

## Hallazgos del prompt (sección 4): estado

| # | Hallazgo | Estado |
|---|---|---|
| 4.1 | Costo de las personas en 4–5 lugares | **Confirmado y ampliado: 8 lugares** (sección 3) |
| 4.2 | Margen vs ganancia en el piso HH | **Confirmado**, y también en las familias de la Biblioteca (sección 4) |
| 4.3 | Cobrar dos veces los sueldos | **Confirmado** (gastos sugeridos) |
| 4.4 | La línea no dice de quién son las horas | **Confirmado** |
| 4.5 | «Antes de enviar» no avisa | **Confirmado** (solo «bajo el costo») |
| 4.6 | Socios «sin línea»; no hay valor de la hora propia | **Confirmado**, con sus tres causas |
| 4.7 | No hay cierre de trabajo | **Confirmado** |
| 4.8 | No hay vista del mes | **Confirmado** (el dashboard tiene ventas, pipeline, cierre, ticket y el panel de dinero) |
| 4.9 | IVA sin PPM ni retenciones; nada avisa de compras con boleta | **Confirmado** |
| 4.10 | README, zips, `IA.txt`, eslint 15 | **Confirmado**, más un zip en `docs/marca` |

---

## (a) Lo que contradice el prompt o no calza con el código

1. **`estructura_costos.ganancia_deseada` ya tiene otro sentido.** Es el % de las ventas que se quiere ganar después de pagar los fijos. Por omisión vale 10 y alimenta la «utilidad recomendada». Usarlo como «utilidad objetivo de las horas propias» (20 %) cambiaría lo que muestra Utilidad. → Propongo una clave nueva.
2. **No son 4–5 costos sino 8.** Hay que sumar `costos_hora` por usuario (una tabla sin pantalla), el valor por hora del Traslado (otro número en el navegador) y el costo de las líneas que llegan desde HH.
3. **«Las columnas nuevas heredan el RLS de `trabajadores`»** es correcto, pero entonces quien cotiza sin ver los sueldos no puede calcular las tarifas en su navegador. → Hace falta la «foto» o la función (ver 9).
4. **«Tipo de trabajo» (fase 27) ya existe dos veces:** en el levantamiento, con otras opciones, y como categoría de los trabajos tipo de HH. → Una tercera lista confundiría.
5. **El ejemplo de la sección 2 omite el impuesto único** (segunda categoría). Con la UTM a unos $72.440, la base de $1.000.000 pasa el tramo exento por unos $22.000. El impuesto sería de unos $900, así que el bruto real queda unos $1.100 más alto. Es menor, y `sueldoBruto()` ya permite sumarlo en «otros descuentos». No cambia las pruebas: las cifras del prompt siguen sirviendo como caso de prueba.

**Lo que sí calza** (verificado): utilidad por tipo 25/48/29/29; parámetros HH 140 h, factor 1,35, 25 % y 30 %; retención 15,25 %; Cuadrilla con 7.500 por omisión; `costoExterno`, `lineasDeArticulo`, `lineaFuera`, `nuevoId`, `pegarLista.ts`, `plantillasCotService`, `BuscadorCatalogo`, `desglosarCobro`, `saldoAFavor`, `HORAS_JORNADA = 9`; y que las líneas nuevas entran con IVA 19 %.

## (b) Propuesta de ajustes a las fases (sin implementar)

- **Fase 26:**
  1. Guardar en `estructura_costos` una **foto del modelo**: tarifa de equilibrio, tarifa mínima, meta del mes, horas facturables y la fecha del cálculo, sin sueldos. Se guarda al apretar «Guardar» en Costos de la empresa, y el cotizador, la Cuadrilla, HH y el tablero leen solo eso.
  2. Usar una clave nueva, `utilidad_objetivo`, en vez de reutilizar `ganancia_deseada`.
  3. Tomar como horas facturables por omisión el `horas_facturables_mes` que ya existe en `hh_parametros` (140), o decidir uno y mostrarlo, para no tener un tercer número (el prompt usa 120).
  4. Mostrar en Costos de la empresa la tabla de los 8 lugares, con su valor actual al lado del valor del modelo, para que se vea qué está desalineado.
  5. Marcar `costos_hora` como obsoleta (solo con un comentario; no se borra).
- **Fase 27:**
  1. **«Tipo de trabajo»:** usar las **categorías de los trabajos tipo de HH** como lista (ya tienen Electricidad, CCTV y acceso, Pantallas LED…), en vez de una tercera. El campo del levantamiento queda como «alcance» (nueva, ampliación…).
  2. **«Cotización rápida»:** que use recetas y el catálogo detallado. Así el anteproyecto HH deja de llevar los materiales en una sola línea, o se le agrega esa opción.
- **Fase 28:**
  1. Sumar a `faltantesDTE()` los dos controles que faltan: 33 todo exento → 34, y que los montos cuadren. Va como **propuesta aparte**, porque el prompt pide no tocar el DTE.
  2. El aviso «¿de verdad es exento?» debería mirar la cotización completa (como IV-0080, toda exenta), no cada línea.
- **Fase 29:**
  1. Que el presupuesto de ejecución pueda llevar la **persona** en las líneas de mano de obra propia (hoy `trabajador_id: null`).
  2. Que al registrar se sugiera la línea por persona, no solo cuando hay una sola.

  Así los socios dejan de quedar «sin línea» sin depender de «asignar en lote».
- **Fase 30:** leer `cotizacion_resultado` y la foto del modelo; no recalcular todas las cotizaciones en el navegador.
- **Fase 31:** sumar a las propuestas los colores escritos a mano y los diálogos nativos (`confirm` y `prompt`) de las pantallas del programa.

**Propuestas fuera de alcance**, anotadas y sin tocar: alinear `eslint-config-next` con Next 16; sacar los `.zip` e `IA.txt` del repo; dividir `EditorCotizacion.tsx`; pruebas para `lib/dte.ts` y `lib/permisos.ts`; reemplazar los diálogos nativos.

---

*Fin de la Etapa 0. Espero tu OK, y tus decisiones sobre la sección «b», antes de partir con la fase 26.*
