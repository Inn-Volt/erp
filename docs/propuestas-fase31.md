# Propuestas de la fase 31 (solo propuestas: no se aplicaron)

Diciembre 2026. El programa pide **proponer y no hacer** estos tres cambios, porque tocan
dependencias, archivos de la raíz o un componente grande. Cada uno va con sus riesgos y el esfuerzo.
Si apruebas alguno, va en su propio PR.

---

## 1. Alinear `eslint-config-next` con `next` 16

**Hoy:** `next` es `^16.4.6` y `eslint-config-next` es `15.2.4` (`package.json:24,41`). El lint pasa,
pero con las reglas de Next 15. Las reglas nuevas de Next 16 no se revisan, por ejemplo las de las
APIs asíncronas de `params` y `cookies`.

**Propuesta:** subir `eslint-config-next` a la misma versión que `next` (16.x), correr `npm run lint`
y arreglar lo que salga en un PR aparte.

- **Riesgo:** bajo para la app, porque es solo una dependencia de desarrollo y no cambia lo que se
  publica. Pueden salir errores nuevos de lint que haya que corregir antes de mezclar. Puede pedir
  ajustar `eslint.config.mjs` si cambió el formato de la configuración.
- **Esfuerzo:** 1 a 2 horas, según cuántos avisos aparezcan.

## 2. Sacar los `.zip` e `IA.txt` de la raíz

**Hoy:** `cotizador-iv.zip` (≈170 KB), `innvolt V3.zip` (≈390 KB) e `IA.txt` (≈54 KB) están en el
repositorio, que es **público**. Son versiones viejas y notas: la app no los usa.

**Propuesta:**
1. Revisar que no tengan claves, RUT ni datos de clientes. Si los tienen, rotar esas claves aunque se
   borren, porque siguen en el historial de git.
2. Guardarlos fuera del repositorio (Drive), borrarlos con `git rm` y agregar `*.zip` al `.gitignore`.

- **Riesgo:** bajo. Borrarlos no los saca del historial; si tienen algo sensible, la limpieza del
  historial (`git filter-repo`) reescribe `main` y obliga a volver a clonar. Eso va aparte y con tu OK.
- **Esfuerzo:** 30 minutos, más la revisión del contenido.

## 3. Dividir `EditorCotizacion.tsx` en piezas más chicas

**Hoy:** 1.666 líneas, 37 `useState` y 157 estilos en línea
(`components/cotizador/EditorCotizacion.tsx`). Con los paneles de Rentabilidad y Utilidad del
proyecto (fase 27), sacar el resumen ya demostró que se puede hacer por partes.

**Propuesta (en este orden, un PR por paso y sin cambiar el comportamiento):**
1. `useCotizacionDoc()`: el estado del documento, cargar, guardar y la copia de seguridad local.
2. `CabeceraCotizacion`: cliente, título, tipo de trabajo, moneda y validez.
3. `ResumenCotizacion`: la columna derecha, con los totales, Rentabilidad y los botones.
4. `AccionesCotizacion`: enviar, aprobar, PDF, clonar y la revisión.
5. Pasar a un `.module.css` el `<style>` en línea con `!important` del ancho de 1.200 px.

- **Riesgo:** medio. Es el corazón de la venta: un error al mover el estado puede perder lo escrito o
  guardar mal. Lo mitiga hacer un paso por PR, no tocar `calcular()`, y probar cada vez a mano en 380
  y 1.280 px, con y sin «Ver costos», crear, editar, clonar y enviar.
- **Esfuerzo:** 1 a 2 días en total.
