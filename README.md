# InnVolt ERP

ERP de InnVolt para proyectos eléctricos, solares y de pantallas LED: de la solicitud del cliente a la
cotización, el trabajo en terreno, los costos reales, la cobranza y la contabilidad.

Stack: **Next.js 16** (App Router) · **React 19** · **TypeScript** · **Supabase** (Postgres, Auth, RLS,
Storage) · **Netlify**. Producción: <https://innvolt-erp.netlify.app>.

---

## Módulos

| Área | Qué hace | Dónde |
|---|---|---|
| Mi día y Resultados | Tareas, cobros atrasados, KPI comerciales, panel de dinero y **Meta del mes** (contribución vs sueldos y fijos, horas propias, próximos 3 meses, rankings) | `/inicio`, `/dashboard` |
| Clientes | Fichas de clientes y su historial | `/clientes` |
| Solicitudes, agenda y levantamientos | Requerimientos de clientes, visitas técnicas y levantamientos en terreno | `/solicitudes`, `/agenda`, `/levantamiento`, `/visita` |
| Cotizador | Partidas e ítems, **utilidad por proyecto** (por tipo, partida o ítem), **mano de obra del equipo** (cada uno con lo que vale su hora), panel **Lo que deja este trabajo** (con los sueldos de hoy y con los presupuestados), **Cotización rápida**, revisión antes de enviar, PDF y link público para aceptar | `/cotizador`, `/c/[token]` |
| Biblioteca | Precios de materiales | `/biblioteca` |
| Trabajos y proyectos | Estado del trabajo, anteproyecto, **Análisis de proyecto** (presupuesto vs real, valor de la hora propia, flujo de caja) y **cierre del trabajo** | `/trabajos`, `/proyectos` |
| Operación | Órdenes de trabajo, mis OT, bodega, gastos y anticipos, fondos, compras a proveedores | `/ordenes`, `/mis-ot`, `/bodega`, `/gastos`, `/compras` |
| Cobranza | Abonos libres por trabajo, plan de cobro (%, $, UF, US$, «el resto»), lo que se aparta para el SII | `/facturacion` |
| Mano de obra y costos | Un solo lugar para todos los costos: personas con su **sueldo real y su sueldo presupuestado** (contrato, honorarios o externos), gastos fijos, gastos de terreno y utilidad; de ahí salen **lo que vale la hora de cada uno**, el costo base de la empresa y **lo mínimo a facturar**. Incluye la calculadora HH (anteproyecto que se pasa al cotizador) | `/equipo` |
| Finanzas del mes | Todo junto: **lo que entra, lo que sale, lo que hay que guardar para el SII y lo que queda**, que pasa al mes siguiente; pagos de sueldos, bonos, Previred e impuestos, planes («¿me alcanza?»), el año con su impuesto anual, y los libros de ventas y compras con Excel para el contador | `/finanzas` |
| Administración | Usuarios, roles y permisos, personas y competencias, auditoría, configuración (empresa, factura electrónica, «pasar a empresa formal», IA) | `/usuarios`, `/roles`, `/personas`, `/auditoria`, `/configuracion` |

Los permisos se manejan por rol (fase 1) y la base los hace cumplir con RLS. Un módulo cuyo SQL todavía
no se corre no se rompe: la app revisa cada fase con un marcador (`lib/fases.ts`, `useFase(NN)`) y
esconde lo que falta.

---

## Instalación

Requiere **Node 22** y un proyecto de Supabase.

```bash
git clone https://github.com/Inn-Volt/erp.git
cd erp
npm install
cp .env.local.example .env.local   # y completa los valores (ver el archivo: cada variable explica para qué es)
npm run dev                        # http://localhost:3000
```

Variables mínimas: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y, solo en el
servidor, `SUPABASE_SERVICE_ROLE_KEY` (para el link público de la cotización). Las de IA, correo y
avisos push son opcionales y están descritas en `.env.local.example`. En producción van en Netlify →
Site configuration → Environment variables. **Nunca subas `.env.local` ni una service role key.**

---

## Base de datos: orden de los SQL

Se corren a mano en Supabase → **SQL Editor**, en este orden. Todos son **idempotentes** (se pueden
volver a correr) y **aditivos** (no borran datos).

1. `supabase_schema.sql`: el esquema base (clientes, cotizaciones, ajustes).
2. `supabase_solicitudes.sql`
3. `supabase_agenda.sql`
4. `supabase_mejoras_comerciales.sql`
5. Las fases, de menor a mayor:

| Fase | Archivo | Qué agrega |
|---|---|---|
| 1 | `supabase_fase1_usuarios_permisos.sql` | Usuarios, roles, permisos y RLS |
| 2 | `supabase_fase2_operacion.sql` | Operación (OT, bodega) |
| 3 | `supabase_fase3_cotizador.sql` | Cotizador por partidas |
| 4 | `supabase_fase4_cotizador_tecapp.sql` | Cotizador de TecApp |
| 5 | `supabase_fase5_tecapp_operacion.sql` | Operación de TecApp |
| 6 | `supabase_fase6_ot_terreno.sql` | OT en terreno |
| 7 | `supabase_fase7_flujo.sql` | Flujo del trabajo |
| 8 | `supabase_fase8_informes.sql` | Informes |
| 9 | `supabase_fase9_planillas.sql` | Planillas |
| 10 | `supabase_fase10_visita_tecnico.sql` | Visita técnica |
| 11 | `supabase_fase11_levantamientos.sql` | Levantamientos |
| 12 | `supabase_fase12_avisos_agenda.sql` | Avisos de agenda |
| 13 | `supabase_fase13_utilidad.sql` | Utilidad y gastos fijos |
| 14 | `supabase_fase14_push.sql` | Avisos push |
| 15 | `supabase_fase15_revision.sql` | Revisión, compras, horas y resultado del trabajo |
| 16 | `supabase_fase16_aperturas.sql` | Aperturas |
| 17 | `supabase_fase17_descuentos.sql` | Descuentos máximos |
| 18 | `supabase_fase18_imprevistos.sql` | Imprevistos (InnVolt no los usa al cotizar) |
| 19 | `supabase_fase19_fondos.sql` | Fondos por rendir |
| 20 | `supabase_fase20_control_proyecto.sql` | Control de proyecto y mano de obra |
| 21 | `supabase_fase21_anteproyecto.sql` | Anteproyecto |
| 22 | `supabase_fase22_analisis_proyecto.sql` | Análisis de proyecto |
| 23 | `supabase_fase23_calculo_hh.sql` | Calculadora HH y UF del día |
| 24 | `supabase_fase24_forma_pago.sql` | Forma de pago en %, $, UF, US$ |
| 25 | `supabase_fase25_cobranza.sql` | Cobranza con abonos libres, IVA y PPM |
| 26 | `supabase_fase26_costos_empresa.sql` | Costos de la empresa y tarifa de equilibrio |
| 27 | `supabase_fase27_margenes_proyecto.sql` | Utilidad y tipo de trabajo por cotización |
| 28 | (sin SQL) | Empresa formal: F29 estimado y avisos |
| 29 | `supabase_fase29_cierre_trabajo.sql` | Cierre del trabajo |
| 32 | `supabase_fase32_remuneraciones.sql` | Calculadora de remuneraciones chilena y gastos fijos en UF |
| 33 | `supabase_fase33_empresa_unica.sql` | Una sola empresa emisora, con los datos de INNVOLT SpA (no volver a correrla después de editar los datos) |
| 34 | `supabase_fase34_informes_servicio.sql` | Informes de servicio para el cliente, por puntos con fotos |
| 35 | `supabase_fase35_tarifas_mercado.sql` | Tarifas de mano de obra: mercado vs InnVolt y mínimo por salida |
| 36 | `supabase_fase36_facturacion.sql` | Facturación por abono: facturas, boletas y notas de crédito; lo cobrado sin factura del mes |
| 37 | `supabase_fase37_informe_cotizacion.sql` | Del informe de servicio a la cotización: la cotización recuerda de qué informe salió |
| 38 | `supabase_fase38_sueldo_presupuestado.sql` | Sueldo real y presupuestado, la hora de cada persona, el costo base de la empresa y todos los costos en un solo lugar (si se vuelve a correr la 26 o la 32, correr esta después) |
| 39 | `supabase_fase39_propuesta_visita.sql` | La propuesta de visita técnica se acepta y se firma en línea, y llega como solicitud (si se vuelve a correr la 15, correr esta después) |
| 40 | `supabase_fase40_portal_cliente.sql` | El enlace de la propuesta es el portal del cliente: se registra sin clave, queda su ficha y su solicitud aunque no firme, y ve en qué va su visita (si se vuelve a correr la 15 o la 39, correr esta después) |
| 41 | `supabase_fase41_finanzas.sql` | Finanzas del mes: pagos y planes de la empresa, y las tasas de impuestos |
| 42 | `supabase_fase42_finanzas_desde.sql` | Finanzas desde cero: el día en que parte la cuenta, desde cuándo van los sueldos y los trabajos que quedan fuera |
| 43 | `supabase_fase43_en_vivo.sql` | Una cotización entre varios, en vivo: los permisos del canal, invitar a alguien del equipo, y el descuento de lo que no se cobra (si se vuelve a correr la 17, correr esta después) |
| 44 | `supabase_fase44_gastos_informe_tarea.sql` | Un gasto se rinde también en un informe o una tarea (si se vuelve a correr la 19, correr esta después) |
| 45 | `supabase_fase45_gasto_con_factura.sql` | Rendir un gasto con factura: la compra y su IVA se anotan solos (si se vuelve a correr la 20 o la 25, correr esta después) |
| 46 | `supabase_fase46_visita_a_solicitud.sql` | La propuesta de visita con nombre interno, restaurar una anulada o vencida, y el informe de servicio desde la solicitud (si se vuelve a correr la 34, correr esta después) |
| 47 | `supabase_fase47_doble_factor.sql` | Doble factor: con el código del celular activado, la contraseña sola no ve nada (si se vuelve a correr la 1, correr esta después) |

La fase 30 (tablero del mes) y la 31 (pulido) no tienen SQL. Si se vuelve a correr la 20 o la 26, hay que correr la 32 después.

---

## Pruebas

```bash
npm run lint          # eslint
npx tsc --noEmit      # tipos
npm test              # pruebas unitarias (tests/unit, node --test)
npm run test:db       # pruebas de la base: levanta un Postgres de Supabase en Docker, corre todos
                      # los SQL en orden (dos veces cada fase, para probar que son idempotentes)
                      # y luego tests/sql/pruebas_*.sql
npm run build         # build de producción
```

El CI de GitHub (`.github/workflows/ci.yml`) corre lo mismo en cada pull request. Las pruebas usan
números inventados: el repositorio es público, no pongas sueldos, RUT ni claves reales en el código ni
en los fixtures.

En un PC con poca memoria: `NODE_OPTIONS=--max-old-space-size=4096 npm run build`.

---

## Estructura

```
app/                 páginas (App Router); app/(dashboard)/… con sesión, app/c/[token] y app/v/[token] los enlaces del cliente
components/          componentes por módulo (cotizador, trabajos, dashboard, cobranza…)
lib/                 lógica pura y probada (cotizador/calculo, costosEmpresa, horaPropia, metaMensual…)
services/            acceso a Supabase por módulo
hooks/               hooks de React
tests/unit/          pruebas unitarias
tests/sql/           pruebas de la base (correr.sh + pruebas_faseNN.sql)
supabase_*.sql       migraciones (ver el orden arriba)
docs/                auditoría y propuestas
```

---

## Deploy

Netlify publica `main` automáticamente (`netlify.toml`). Antes de mezclar a `main` un cambio que
necesita SQL, corre su `supabase_faseNN.sql` en producción: la app esconde lo que falta, pero lo nuevo
no se ve hasta correrlo.
