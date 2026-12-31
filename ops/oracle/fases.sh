#!/usr/bin/env bash
# Las fases de la base (supabase_*.sql) y cómo saber cuáles tiene una base. Lo usan migraciones.sh y
# migrar-desde-supabase.sh. Uso: source ops/oracle/fases.sh (desde la raíz del repositorio).
#
# Al crear una fase nueva solo hay que sumar su marca aquí abajo (npm test avisa si falta).

# Todos los SQL en el orden en que se corren: los de base y después cada fase por su número.
fases_en_orden() {
  printf '%s\n' supabase_schema.sql supabase_solicitudes.sql supabase_agenda.sql supabase_mejoras_comerciales.sql
  printf '%s\n' supabase_fase[0-9]*_*.sql | sort -V
}

# Qué deja cada fase en la base: una tabla, una tabla.columna o una función(). Desde la 15: las
# anteriores las tiene cualquier base en uso. La 33 (empresa única) solo cambia datos y no deja marca:
# se da por corrida si la base ya tiene la 34 o una posterior.
MARCAS_FASES="
15 compras
16 cotizacion_aperturas
17 descuentos_maximos
18 ajustes_cotizacion.imprevistos_por_tipo
19 fondo_movimientos
20 cotizaciones.flujo_plan
21 presupuesto_lineas
22 presupuesto_lineas.modalidad
23 hh_calculos
24 por_facturar.moneda
25 abonos
26 trabajadores.facturable
27 cotizaciones.utilidades
29 cierres_trabajo
32 trabajadores.costo_empresa_mes
33 -
34 informes_servicio
35 hh_parametros.minimo_salida_uf
36 documentos_venta
37 cotizaciones.informe_id
38 trabajadores.costo_presupuestado_mes
39 propuestas_visita
40 propuestas_visita.registrada_at
41 movimientos_empresa
42 ajustes_cotizacion.trabajos_fuera
43 es_canal_de_cotizacion()
44 gastos.informe_id
45 gastos.compra_id
46 propuestas_visita.referencia
47 sesion_completa()
"

# La consulta que dice, por fase, si la base la tiene: «15|t», «16|f»… (la 33 no sale).
sql_marcas() {
  local n m partes=""
  while read -r n m; do
    [[ -n "$n" && "$m" != - ]] || continue
    [[ -z "$partes" ]] || partes+=" union all "
    case "$m" in
      *"()") partes+="select $n, exists (select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = '${m%??}')" ;;
      *.*)   partes+="select $n, exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = '${m%%.*}' and column_name = '${m#*.}')" ;;
      *)     partes+="select $n, to_regclass('public.$m') is not null" ;;
    esac
  done <<< "$MARCAS_FASES"
  echo "select * from ($partes) x(fase, esta) order by 1"
}

# Desde qué fase puede venir Supabase. Las que falten se corren aquí sobre una base que ya está al
# día, y las anteriores a la 35 no se dejan («cannot change return type of existing function»).
FASE_MINIMA=34

# Lee la respuesta de sql_marcas por la entrada y escribe los SQL que faltan, en orden. Si falta una
# fase intermedia (la base tiene otra posterior) se detiene: correrla después de las demás dejaría
# funciones viejas encima de las nuevas.
fases_que_faltan() {
  local n t f ultima=14 faltan=()
  local -A esta=()
  while IFS='|' read -r n t; do
    [[ "$n" =~ ^[0-9]+$ ]] || continue
    esta[$n]="$t"
    [[ "$t" != t ]] || ultima=$n
  done
  (( ${#esta[@]} )) || { echo "No se pudo leer qué fases tiene la base." >&2; return 1; }
  if (( ultima < FASE_MINIMA )); then
    echo "Supabase va en la fase $ultima; para migrar tiene que tener al menos la $FASE_MINIMA." >&2
    echo "Corre allá (SQL Editor) las que le faltan, en orden, y repite la migración." >&2
    return 1
  fi
  while read -r f; do
    n="${f#supabase_fase}"; n="${n%%_*}"
    [[ "$n" =~ ^[0-9]+$ ]] && (( n >= 15 )) || continue
    if [[ -z "${esta[$n]:-}" && "$n" != 33 ]]; then echo "La fase $n no tiene marca en ops/oracle/fases.sh." >&2; return 1; fi
    if (( n > ultima )); then echo "$f"
    elif [[ "${esta[$n]:-t}" != t ]]; then faltan+=("$f"); fi
  done < <(fases_en_orden)
  if (( ${#faltan[@]} )); then
    echo "Supabase tiene la fase $ultima, pero le faltan anteriores: ${faltan[*]}" >&2
    echo "Córrelas primero en Supabase (SQL Editor), en ese orden, y repite la migración." >&2
    return 1
  fi
}
