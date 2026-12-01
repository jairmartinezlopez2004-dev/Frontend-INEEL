/**
 * medicion5MService.js
 * ---------------------------------------------------------------------------
 * Funciones de acceso al WebService para las mediciones de cinco minutos
 * (perfil 5M) de un medidor (controlador Medicion5MController del backend).
 * Las usa la vista "Perfiles 5 Minutales" (perfiles5m/ConsultaPerfiles5M.jsx).
 *
 * Endpoints (cualquier usuario con sesión; todos de solo lectura):
 *   GET /Vars5M                     -> catálogo de variables { idVar5M, idUnidad, nombre, edo, fases }
 *   GET /Medicion5M/crudo           -> lecturas cada 5 min: { fecha, intervalo (1..288), valor }
 *   GET /Medicion5M/promedio-hora   -> { fecha, hora (0..23), valorPromedio }
 *   GET /Medicion5M/promedio-dia    -> { fecha, valorPromedio }
 *   GET /Medicion5M/promedio-semana -> filas DIARIAS con { anio, semana, fecha, valorPromedio }
 *   GET /Medicion5M/promedio-mes    -> filas DIARIAS con { anio, mes, fecha, valorPromedio }
 *   GET /Medicion5M/promedio-anio   -> promedio mensual { anio, mes, valorPromedio }
 *   GET /Medicion5M/energia-hora    -> total de energía por hora y acumulado del día (solo fase A):
 *                                      { idVar5M, simbolo, fecha, hora, horaTexto, totalHora,
 *                                        acumuladoDia, intervalos }
 *   GET /Medicion5M/energia-dia, energia-semana, energia-mes, energia-anio
 *                                   -> total de energía por periodo (solo fase A):
 *                                      { idVar5M, simbolo, inicio, fin, etiqueta, anio, mes, semana,
 *                                        total, registros, registrosEsperados, completo }
 *
 * El backend no permite modificar mediciones: solo se consultan las vistas.
 *
 * Todas las consultas reciben idMedidor, idVar5M, fechaInicio y fechaFin
 * (yyyy-MM-dd, ambos incluidos) y fase (1 A, 2 B, 3 C). Si no hay ninguna
 * fila el backend responde 404 con un mensaje; aquí se devuelve como lista
 * vacía junto con ese mensaje, porque no es un error sino "sin datos".
 *
 * Las vistas semanal y mensual devuelven un valor por día etiquetado con su
 * semana o mes; aquí se agrupan para obtener un solo promedio por semana o
 * por mes (promedio de los promedios diarios).
 *
 * Variables de energía (kWh, kVARh): no se promedian. Sus agrupaciones son
 * las de AGRUPACIONES_ENERGIA: "Cada 5 minutos" muestra cada registro tal
 * cual (ruta crudo, fase A) y los totales usan su ruta de energía del backend
 * (energia-hora, energia-dia, energia-semana, energia-mes, energia-anio), que
 * ya entrega la suma de los registros de 5 minutos del periodo y cuántos
 * registros entraron. La pantalla no suma ni promedia: si de 00:00 a 01:00
 * hay 12 registros de 1 kWh, el total de esa hora es 12 kWh.
 */
import { ApiError, apiGet } from './api'
import { listarUnidades } from './unidadesService'

// Ruta del WebService usada en este módulo (relativa a la URL base).
const RUTA = '/Medicion5M'

// Catálogo de respaldo de las variables de 5 minutos (tabla Vars5M). Se usa
// mientras GET /Vars5M no responde (la base de datos aún no tiene la columna
// `fases` que lee el backend). `fases` = en cuántas fases se mide: 1 = solo
// fase A (energías), 3 = A, B y C.
export const VARIABLES_5M = [
  { id: 1, nombre: 'Energía entregada', unidad: 'kWh', fases: 1 },
  { id: 2, nombre: 'Energía recibida', unidad: 'kWh', fases: 1 },
  { id: 3, nombre: 'Energía reactiva I', unidad: 'kVARh', fases: 1 },
  { id: 4, nombre: 'Energía reactiva II', unidad: 'kVARh', fases: 1 },
  { id: 5, nombre: 'Energía reactiva III', unidad: 'kVARh', fases: 1 },
  { id: 6, nombre: 'Energía reactiva IV', unidad: 'kVARh', fases: 1 },
  { id: 7, nombre: 'Potencia activa', unidad: 'kW', fases: 3 },
  { id: 8, nombre: 'Potencia reactiva', unidad: 'kVAR', fases: 3 },
  { id: 9, nombre: 'Voltaje', unidad: 'V', fases: 3 },
  { id: 10, nombre: 'Corriente', unidad: 'A', fases: 3 },
  { id: 11, nombre: 'Factor de potencia', unidad: '', fases: 3 },
  { id: 12, nombre: 'THD voltaje', unidad: '%', fases: 3 },
  { id: 13, nombre: 'THD corriente', unidad: '%', fases: 3 },
]

/**
 * Variables de 5 minutos activas (GET /Vars5M), con el símbolo de su unidad
 * (GET /Unidades), ordenadas por ID.
 * @returns {Promise<Array<{ id, nombre, unidad, fases }>>}
 */
export async function listarVariables5M({ signal } = {}) {
  const [variables, unidades] = await Promise.all([apiGet('/Vars5M', { signal }), listarUnidades({ signal })])
  const simboloDe = new Map(unidades.map((u) => [u.id, u.simbolo]))
  return variables
    .filter((v) => v.edo)
    .map((v) => ({ id: v.idVar5M, nombre: v.nombre, unidad: simboloDe.get(v.idUnidad) ?? '', fases: v.fases }))
    .sort((a, b) => a.id - b.id)
}

// Fases que acepta el backend. `color` es el de su serie en la gráfica
// (primeros tres colores de la paleta categórica, validados para daltonismo).
export const FASES = [
  { id: 1, nombre: 'A', color: '#2a78d6' },
  { id: 2, nombre: 'B', color: '#eb6834' },
  { id: 3, nombre: 'C', color: '#1baf7a' },
]

const dosDigitos = (n) => String(n).padStart(2, '0')
const tresDigitos = (n) => String(n).padStart(3, '0')

/**
 * "HH:MM" de inicio de un intervalo de 5 minutos. En Medicion5M el intervalo
 * va de 1 a 288: 1 = 00:00-00:05 (se muestra 00:00), 288 = 23:55-24:00
 * (se muestra 23:55), igual que las vistas por hora del backend.
 */
export function horaDeIntervalo(intervalo) {
  const minutos = (intervalo - 1) * 5
  return `${dosDigitos(Math.floor(minutos / 60))}:${dosDigitos(minutos % 60)}`
}

/** Formato numérico de la interfaz (hasta 3 decimales; "—" si no hay valor). */
export const formatoValor = (v) =>
  v == null ? '—' : v.toLocaleString('es-MX', { maximumFractionDigits: 3 })

/**
 * Indica si una variable es de energía (unidad kWh o kVARh). Las energías se
 * consultan como totales, nunca como promedios.
 * @param {{ unidad?: string }|undefined} variable
 */
export const esVariableEnergia = (variable) => Boolean(variable?.unidad?.endsWith('h'))

/**
 * Días { desde, hasta } (yyyy-MM-dd) de la semana de la vista de promedios a
 * la que pertenece `fecha`. La vista usa DATEPART(WEEK) de SQL Server: la
 * semana empieza en domingo y se corta el 1 de enero y el 31 de diciembre.
 * Sirve para ubicar los eventos en su semana.
 */
function diasDeSemanaSql(fecha) {
  const [a, m, d] = fecha.split('-').map(Number)
  const dia = new Date(Date.UTC(a, m - 1, d))
  const inicio = new Date(dia)
  inicio.setUTCDate(dia.getUTCDate() - dia.getUTCDay()) // domingo anterior (o el mismo día)
  const fin = new Date(inicio)
  fin.setUTCDate(inicio.getUTCDate() + 6)
  const iso = (x) => x.toISOString().slice(0, 10)
  return {
    desde: inicio.getUTCFullYear() < a ? `${a}-01-01` : iso(inicio),
    hasta: fin.getUTCFullYear() > a ? `${a}-12-31` : iso(fin),
  }
}

/** Promedia las filas diarias que comparten la misma clave (semana o mes). */
function agruparPromedio(filas, claveDe, etiquetaDe) {
  const grupos = new Map()
  for (const f of filas) {
    const clave = claveDe(f)
    if (!grupos.has(clave)) grupos.set(clave, { fila: f, suma: 0, n: 0 })
    if (f.valorPromedio != null) {
      grupos.get(clave).suma += f.valorPromedio
      grupos.get(clave).n += 1
    }
  }
  return [...grupos.entries()].map(([clave, { fila, suma, n }]) => ({
    clave,
    etiqueta: etiquetaDe(fila),
    valor: n > 0 ? suma / n : null,
  }))
}

// Lecturas cada 5 minutos (ruta crudo): una fila por intervalo de 5 minutos.
const normalizarCrudo = (filas) =>
  filas.map((f) => ({
    clave: `${f.fecha} ${tresDigitos(f.intervalo)}`,
    etiqueta: `${f.fecha} ${horaDeIntervalo(f.intervalo)}`,
    valor: f.valor,
  }))

// Agrupaciones disponibles: ruta del endpoint y cómo normalizar sus filas a
// { clave, etiqueta, valor }. La `clave` identifica el periodo y se ordena
// como texto (dígitos con ceros a la izquierda), para empatar y ordenar los
// periodos de varias fases.
export const AGRUPACIONES = [
  {
    id: 'crudo',
    nombre: 'Cada 5 minutos',
    // tipoValor: qué es cada valor que se muestra (encabezados de la tabla y eje de la gráfica).
    tipoValor: 'Lectura',
    ruta: 'crudo',
    // cadaCincoMinutos: muchos puntos; la pantalla limita el rango a un mes.
    cadaCincoMinutos: true,
    normalizar: normalizarCrudo,
  },
  {
    id: 'hora',
    nombre: 'Promedio por hora',
    tipoValor: 'Promedio',
    ruta: 'promedio-hora',
    normalizar: (filas) =>
      filas.map((f) => ({
        clave: `${f.fecha} ${dosDigitos(f.hora)}`,
        etiqueta: `${f.fecha} ${dosDigitos(f.hora)}:00`,
        valor: f.valorPromedio,
      })),
  },
  {
    id: 'dia',
    nombre: 'Promedio por día',
    tipoValor: 'Promedio',
    ruta: 'promedio-dia',
    normalizar: (filas) =>
      filas.map((f) => ({ clave: f.fecha, etiqueta: f.fecha, valor: f.valorPromedio })),
  },
  {
    id: 'semana',
    nombre: 'Promedio por semana',
    tipoValor: 'Promedio',
    ruta: 'promedio-semana',
    normalizar: (filas) => {
      const claveSemana = (f) => `${f.anio}-${dosDigitos(f.semana)}`
      // Un día de cada semana, para saber qué días abarca (ubicar eventos).
      const unDia = new Map(filas.map((f) => [claveSemana(f), f.fecha]))
      return agruparPromedio(filas, claveSemana, (f) => `${f.anio} · semana ${f.semana}`).map((p) => ({
        ...p,
        ...diasDeSemanaSql(unDia.get(p.clave)),
      }))
    },
  },
  {
    id: 'mes',
    nombre: 'Promedio por mes',
    tipoValor: 'Promedio',
    ruta: 'promedio-mes',
    normalizar: (filas) =>
      agruparPromedio(
        filas,
        (f) => `${f.anio}-${dosDigitos(f.mes)}`,
        (f) => `${f.anio}-${dosDigitos(f.mes)}`,
      ),
  },
  {
    id: 'anio',
    nombre: 'Promedio mensual del año',
    tipoValor: 'Promedio',
    ruta: 'promedio-anio',
    normalizar: (filas) =>
      filas.map((f) => ({
        clave: `${f.anio}-${dosDigitos(f.mes)}`,
        etiqueta: `${f.anio}-${dosDigitos(f.mes)}`,
        valor: f.valorPromedio,
      })),
  },
]

// Normaliza los totales por periodo de energia-dia/semana/mes/anio. La clave
// es el primer día del periodo (yyyy-MM-dd), que ordena bien como texto; la
// etiqueta ("2026-11-18", "2026 · semana 47", "2026-11", "2026") la manda el
// backend, igual que las lecturas que entraron y las esperadas. Un periodo
// sin ninguna lectura con valor se muestra "Sin datos", no 0: el backend
// manda total 0 en los días cuyas lecturas están todas en NULL.
const normalizarTotalPeriodo = (filas) =>
  filas.map((f) => ({
    clave: f.inicio,
    etiqueta: f.etiqueta,
    // Días que abarca el periodo (para ubicar los eventos por semana).
    desde: f.inicio,
    hasta: f.fin,
    valor: f.registros > 0 ? f.total : null,
    lecturas: f.registros,
    esperadas: f.registrosEsperados,
  }))

// Agrupaciones de las variables de energía (solo fase A): cada registro de 5
// minutos tal cual, o totales calculados por el backend. Sustituyen a
// AGRUPACIONES cuando la variable elegida es de energía.
export const AGRUPACIONES_ENERGIA = [
  {
    // Cada registro de 5 minutos tal cual llega de la base (la energía de ese
    // intervalo), sin sumar. Usa la ruta crudo, que sí recibe fase: siempre la A.
    id: 'energia5m',
    nombre: 'Cada 5 minutos',
    energia: true,
    faseFija: 1,
    cadaCincoMinutos: true,
    // Cada punto es un solo registro: no lleva columna "Lecturas".
    sinLecturas: true,
    tipoValor: 'Lectura',
    ruta: 'crudo',
    normalizar: normalizarCrudo,
  },
  {
    id: 'totalHora',
    nombre: 'Total por hora',
    energia: true,
    tipoValor: 'Total',
    ruta: 'energia-hora',
    normalizar: (filas) =>
      filas.map((f) => ({
        clave: `${f.fecha} ${dosDigitos(f.hora)}`,
        etiqueta: `${f.fecha} ${f.horaTexto ?? `${dosDigitos(f.hora)}:00`}`,
        valor: f.totalHora,
        // Registros de 5 minutos de la hora (intervalos que manda el backend) de 12 posibles.
        lecturas: f.intervalos,
        esperadas: 12,
      })),
  },
  { id: 'totalDia', nombre: 'Total por día', energia: true, tipoValor: 'Total', ruta: 'energia-dia', normalizar: normalizarTotalPeriodo },
  { id: 'totalSemana', nombre: 'Total por semana', energia: true, tipoValor: 'Total', ruta: 'energia-semana', normalizar: normalizarTotalPeriodo },
  { id: 'totalMes', nombre: 'Total por mes', energia: true, tipoValor: 'Total', ruta: 'energia-mes', normalizar: normalizarTotalPeriodo },
  { id: 'totalAnio', nombre: 'Total por año', energia: true, tipoValor: 'Total', ruta: 'energia-anio', normalizar: normalizarTotalPeriodo },
]

// Equivalencias para cambiar de agrupación al pasar de una variable normal a
// una de energía (o al revés) sin perder el periodo que se tenía elegido.
const EQUIVALENCIAS = {
  crudo: 'energia5m',
  energia5m: 'crudo',
  hora: 'totalHora',
  dia: 'totalDia',
  semana: 'totalSemana',
  mes: 'totalMes',
  anio: 'totalAnio',
  totalHora: 'hora',
  totalDia: 'dia',
  totalSemana: 'semana',
  totalMes: 'mes',
  totalAnio: 'anio',
}

/** Agrupaciones que se ofrecen para una variable (solo totales si es de energía). */
export const agrupacionesPara = (variable) => (esVariableEnergia(variable) ? AGRUPACIONES_ENERGIA : AGRUPACIONES)

/** Busca una agrupación (normal o de energía) por su id. */
export const buscarAgrupacion = (id) => [...AGRUPACIONES, ...AGRUPACIONES_ENERGIA].find((a) => a.id === id)

/**
 * Agrupación válida para la variable: la misma si se ofrece para ella o, si
 * no, su equivalente (p. ej. "Promedio por día" pasa a "Total por día").
 */
export function agrupacionCompatible(agrupacion, variable) {
  const opciones = agrupacionesPara(variable)
  if (opciones.some((a) => a.id === agrupacion)) return agrupacion
  const equivalente = EQUIVALENCIAS[agrupacion]
  return opciones.some((a) => a.id === equivalente) ? equivalente : opciones[0].id
}

/**
 * Consulta una serie de mediciones de 5 minutos.
 * @param {object} filtros
 * @param {number} filtros.idMedidor
 * @param {number} filtros.idVar5M
 * @param {number} filtros.fase - 1, 2 o 3.
 * @param {string} filtros.fechaInicio - yyyy-MM-dd.
 * @param {string} filtros.fechaFin - yyyy-MM-dd.
 * @param {string} filtros.agrupacion - id de AGRUPACIONES o de AGRUPACIONES_ENERGIA.
 * @returns {Promise<{ puntos: Array<object>, mensaje: string|null }>}
 *   `mensaje` trae el aviso del backend cuando no hay datos.
 */
export async function consultarMedicion5M(
  { idMedidor, idVar5M, fase, fechaInicio, fechaFin, agrupacion },
  { signal } = {},
) {
  const { ruta, normalizar, energia, faseFija } = buscarAgrupacion(agrupacion)
  // Las rutas de energía solo trabajan en fase A y por eso no reciben fase;
  // "Cada 5 minutos" de energía usa la ruta crudo, que sí la pide: va fija la A.
  const parametros = { idMedidor, idVar5M, fechaInicio, fechaFin }
  if (faseFija) parametros.fase = faseFija
  else if (!energia) parametros.fase = fase
  const url = `${RUTA}/${ruta}?${new URLSearchParams(parametros)}`
  try {
    const filas = await apiGet(url, { signal })
    return { puntos: normalizar(filas ?? []), mensaje: null }
  } catch (err) {
    if (err instanceof ApiError && err.httpStatus === 404) {
      return { puntos: [], mensaje: err.message }
    }
    throw err
  }
}

/**
 * Consulta varias fases a la vez. El backend recibe una sola fase por
 * petición, así que se hace una por fase, en paralelo.
 * @param {object} filtros - Mismos campos que consultarMedicion5M, pero con
 *   `fases` (arreglo de 1, 2 o 3) en lugar de `fase`.
 * @returns {Promise<{ series: Array<{ fase: number, puntos: Array<object> }>,
 *   periodos: Array<{ clave: string, etiqueta: string }>, mensaje: string|null }>}
 *   `periodos` es la unión ordenada de los periodos de todas las fases;
 *   `mensaje` trae el aviso del backend cuando ninguna fase tiene datos.
 */
export async function consultarFases({ fases, ...filtros }, { signal } = {}) {
  const resultados = await Promise.all(
    fases.map((fase) => consultarMedicion5M({ ...filtros, fase }, { signal })),
  )
  const series = fases.map((fase, i) => ({ fase, puntos: resultados[i].puntos }))

  const periodos = new Map()
  for (const { puntos } of series) {
    for (const p of puntos) {
      // desde/hasta solo vienen en las semanas (días que abarca el periodo).
      if (!periodos.has(p.clave)) periodos.set(p.clave, { etiqueta: p.etiqueta, desde: p.desde, hasta: p.hasta })
    }
  }
  const ordenados = [...periodos.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([clave, datos]) => ({ clave, ...datos }))

  return {
    series,
    periodos: ordenados,
    mensaje: ordenados.length === 0 ? resultados[0].mensaje : null,
  }
}
