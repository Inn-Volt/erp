# Análisis de usabilidad de InnVolt ERP

Diciembre de 2026. Se revisaron las 36 pantallas, el menú y los componentes comunes, y se midió el
código para encontrar patrones. Falta la otra mitad: **verlo con una persona usándolo** (ver «Cómo
seguir», al final).

## Lo que ya funciona bien (no tocar)

- **Orientación.** 55 de las 57 pantallas usan el mismo encabezado. Arriba se ve dónde estás
  («Comercial › Cotizaciones»).
- **Buscador global** (Ctrl+K o «/»). Busca clientes, cotizaciones y secciones, y permite crear
  desde ahí.
- **Menú por grupos**, que muestra solo lo que cada rol puede usar. Se pliega a íconos.
- **Ctrl+S, Esc y avisos de cambios sin guardar** en el editor de cotización.
- **En el celular:** los campos miden 16 px (el iPhone no hace zoom) y las ventanas salen como hoja
  desde abajo.
- **Esqueletos de carga** en vez de pantallas en blanco.

## Lo que se arregló en esta rama

| # | Problema | Arreglo |
|---|---|---|
| 1 | En la partida del cotizador, la línea de mano de obra se desarmaba y la tabla obligaba a desplazarse de lado en un notebook. | La tabla se adapta al ancho de la tarjeta: cuando no cabe, cada línea pasa a ficha. «Horas propias o externas» va en una sola fila, con «h c/u» o «h/día» dentro del campo. |
| 2 | 13 tablas (análisis, flujo de caja, historial, contabilidad, bodega, fondos…) se cortaban en el celular. | Cuando no caben pasan a fichas, y cada dato muestra el nombre de su columna. |
| 3 | El resumen del cotizador solo iba al lado en pantallas de 1200 px o más. | Ahora va al lado según el espacio real del editor (cuenta si el menú está abierto o plegado), y se desplaza solo. |
| 4 | **173 avisos en 69 pantallas** mostraban el error técnico tal cual, casi siempre en inglés («violates row-level security policy…»), y desaparecía a los 4 s. | Se traducen en un solo lugar: «No tienes permiso…», «Ya existe…», «No hay conexión…», «Tu sesión expiró…». El error dura 9 s y lo anuncia el lector de pantalla. |
| 5 | Los botones chicos medían 32 px; con el dedo cuesta acertarles. | En pantallas táctiles miden 40 px (y 36 px los más chicos). |
| 6 | **56 ventanas del navegador** («Aceptar / Cancelar»): se ven distintas a la app, en el celular no se entienden y el botón no dice qué hace. | Hay diálogos propios: el botón dice «Eliminar», «Emitir», «Marcar»; lo que borra va en rojo; Esc cancela; los motivos se escriben en un cuadro grande. |
| 7 | 57 colores fijos se leían mal en modo oscuro, y el ámbar de los avisos no se leía bien sobre blanco. | Usan los colores del tema, y hay un `--warning` que se lee en ambos modos. |
| 8 | Solo la cotización avisaba al salir con cambios sin guardar. | También avisan el presupuesto del proyecto y el cálculo de HH. El informe de visita y el acta de entrega no lo necesitan, porque se guardan solos. |

## Pendiente, por prioridad

### Alta

**A. Nombres del menú que se confunden.** Estos son los casos:
- Hay cinco nombres para cosas parecidas: «Trabajos», «Proyectos», «Órdenes de trabajo», «Mis OT» y
  «Tareas». Quien llega nuevo no sabe dónde registrar qué.
- «Equipo y costos» y «Costos de la empresa» suenan a lo mismo. La primera trata de quién sale la
  mano de obra; la segunda, del costo fijo mensual.
- «Dashboard» está en inglés y convive con «Mi día».
- **Hecho:** «Dashboard» pasó a «Resultados» y «Equipo y costos» a «Mano de obra». No quedó
  «Sueldos del equipo» porque la pantalla también tiene a los externos, que no tienen sueldo.
- Falta:
  - una línea de ayuda bajo cada opción del menú y en el buscador;
  - decidir si «Proyectos» y «Trabajos» deben ser una sola cosa.
- **Unir Proyectos y Trabajos necesita tu decisión.**

**B. Ayudas que solo se ven con el mouse.** Hay **122 explicaciones largas** escritas como texto
flotante (`title`), por ejemplo qué es la utilidad, el IVA o las horas propias. En el celular y la
tablet no aparecen. La propuesta es un botón «?» que muestre la ayuda al tocarlo, en las ~30 más
importantes.

**C. Letra diminuta.** Hay **71 textos de menos de 11 px**, sobre todo en la partida del cotizador
(12) y en solicitudes (12). Conviene subirlos a un mínimo de 11,5 px, revisando cada pantalla en
vivo, porque hay columnas justas.

### Media

**D. El editor de cotización está muy cargado.** Tiene 1.666 líneas y 37 estados, y es la pantalla
más usada. La propuesta:
- un modo «simple» que esconda los costos internos, la IA y las plantillas hasta que se pidan;
- separar el código en partes (ya propuesto en `propuestas-fase31.md`).

**E. Colores de estado en las etiquetas** (gastos, facturas, anticipos, pedidos, OT). Se mezclan
con transparencia y por eso quedaron fijos. Se pueden pasar a `color-mix()` para que también sigan
el tema.

**F. Listas vacías sin explicación.** Hay 55 lugares donde un error al cargar se ignora. Está bien
para fotos y nombres, pero en 3 o 4 casos el usuario ve una lista vacía sin saber por qué. Por
ejemplo, las OT de bodega y los clientes al crear una OT.

**G. Primeros pasos.** Un usuario nuevo llega a «Mi día» sin guía. Se puede agregar una lista
corta que desaparece al completarse: datos de la empresa, costos, biblioteca y primer cliente.

### Baja

**H.** Tres avisos del link público del cliente (`/c/[token]`) siguen siendo del navegador. Quedó
fuera de alcance; requiere tu visto bueno.

**I.** Los mapas de colores de los gráficos son fijos a propósito (paletas validadas para claro y
oscuro).

## Cómo seguir

1. **Probarlo con una persona real**, idealmente alguien del equipo que no lo haya hecho. Son cinco
   tareas cronometradas:
   - crear una cotización y enviarla;
   - aprobarla;
   - registrar un gasto con boleta;
   - anotar un abono;
   - cerrar el trabajo.

   Donde se detenga o pregunte, ahí está lo siguiente que hay que arreglar.
2. **Revisar en pantalla:** celular de 375 px, tablet de 768 px y notebook de 1280 px, en claro y en
   oscuro. Las fichas y los diálogos de esta rama se verificaron con tipos, lint, pruebas y
   compilación, pero no con sesión iniciada.
