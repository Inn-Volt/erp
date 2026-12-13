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

## Segunda ronda (lo que recomendé y se hizo)

| Tema | Qué se hizo |
|---|---|
| Menú | «Dashboard» pasó a **Resultados** y «Equipo y costos» a **Mano de obra** (no «Sueldos del equipo», porque la pantalla también tiene a los externos). Cada opción lleva una frase de para qué sirve: sale al pasar el mouse y en el buscador, que **busca también por ella** («sueldo» encuentra Mano de obra; «factura», Cobranza y Compras). |
| Ayudas con el dedo | En vez de un «?» en 30 lugares, una sola pieza para las **257 explicaciones**: en celular y tablet, **tocar** un texto subrayado con puntos muestra su explicación, y **mantener apretado** un botón muestra la suya sin apretarlo. |
| Letra diminuta | Ningún texto queda bajo 11,2 px. Se corrigieron 71 textos; solo quedan los rótulos del menú plegado y el número de la campana, que van en espacios fijos. |
| Etiquetas de estado | Los estados de trabajos, OT y materiales usan los colores del tema, con fondo suave (`color-mix`). |
| Listas vacías | Siete cargas que fallaban en silencio ahora dicen qué no cargó (biblioteca del cotizador, clientes, OT abiertas, plantillas, proyectos, bodegas). |
| Link público | Si falla la descarga del PDF o la respuesta del cliente, el aviso sale en la misma página, ya no en una ventana del navegador. |

## Lo que recomiendo NO hacer (por ahora)

- **Unir Proyectos y Trabajos.** Son cosas distintas: un *trabajo* es una cotización aprobada; un
  *proyecto* junta varias cotizaciones y OT de una obra grande. Unirlos obliga a mover datos y
  pantallas que ya usan. Con la frase de ayuda del menú se entiende la diferencia.
- **Modo simple del editor de cotización.** Ustedes cotizan mirando costos y utilidad todo el
  tiempo: esconderlos los haría ir y volver. Sí conviene, más adelante, separar el código del
  editor en partes (es mantención, no cambia lo que ven).
- **Primeros pasos.** La empresa ya está configurada, así que para ustedes no aparecería nunca.
  Sirve si algún día entra otra empresa al sistema.

Los mapas de colores de los gráficos, del PDF y de algunas etiquetas que van con letra blanca sobre
color siguen fijos a propósito: así se leen igual en claro y en oscuro.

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
   oscuro. Todo se verificó con tipos, lint, pruebas y compilación, pero no con sesión iniciada.
