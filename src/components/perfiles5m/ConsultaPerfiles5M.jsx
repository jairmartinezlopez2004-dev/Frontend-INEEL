/**
 * ConsultaPerfiles5M.jsx
 * ---------------------------------------------------------------------------
 * Vista de la opción "Perfiles 5 Minutales" de la pantalla principal:
 * consulta el perfil de cinco minutos guardado en la base de datos (tabla
 * Medicion5M y sus vistas de promedios) de cualquier medidor.
 *
 * Rol en el sistema:
 * - El usuario elige medidor (agrupado por controlador RF), variable, una o
 *   varias fases (A, B, C), rango de fechas y agrupación (cada 5 minutos, o
 *   promedio por hora, día, semana, mes o mensual del año) y pulsa "Consultar".
 * - En las variables de energía (kWh, kVARh) la agrupación ofrece cada 5
 *   minutos (cada registro tal cual) y totales (por hora, día, semana, mes o
 *   año): se suman los registros de 5 minutos, sin promedios. Solo se miden
 *   en la fase A.
 * - El resultado se muestra tal como lo envía el backend: una gráfica de
 *   ECharts con una serie por fase (GraficaECharts.jsx) y la tabla de valores
 *   con una columna por fase. No se muestra un resumen calculado en pantalla
 *   (mínimo, promedio, máximo, total): el backend no lo envía.
 * - Navegación: la gráfica se acerca y recorre con la rueda del mouse, el
 *   minimapa inferior o su barra de herramientas (que también tiene "Ver
 *   todo"). La tabla sigue al tramo visible.
 * - Las fases se ocultan o muestran desde la leyenda de la gráfica, sin
 *   volver a consultar.
 * - Eventos registrados: lista los eventos del medidor dentro del rango
 *   consultado y los marca en la gráfica, para ver qué pasó en una subida o
 *   bajada. El backend guarda solo la fecha del evento (sin hora), así que se
 *   marca el día completo.
 * - "Exportar a Excel" descarga lo consultado (todas las fases en una hoja,
 *   con portada, gráfica y resumen) mediante services/exportarExcel5M.js.
 * - Es de solo consulta para todos los roles: el backend solo expone las
 *   vistas de lectura, no la edición de mediciones.
 *
 * Se comunica con el WebService a través de services/medicion5MService.js
 * (mediciones), services/controladoresRFService.js (lista de medidores),
 * services/eventosRegService.js y services/eventosConfigService.js (eventos).
 */
import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import {
  FASES,
  VARIABLES_5M,
  agrupacionCompatible,
  agrupacionesPara,
  buscarAgrupacion,
  consultarFases,
  formatoValor,
  listarVariables5M,
} from '../../services/medicion5MService'
import { listarControladoresRF } from '../../services/controladoresRFService'
import { listarRegistros } from '../../services/eventosRegService'
import { listarEventos } from '../../services/eventosConfigService'
import { claseControl } from '../common/clasesFormulario'
import SelectorRangoFechas from '../common/SelectorRangoFechas'
import { ChartLine, FileSpreadsheet, Search } from 'lucide-react'
import TituloSeccion from '../common/TituloSeccion'
import { BotonPrimario } from '../common/Botones'
// La gráfica se carga bajo demanda: ECharts (~600 KB) solo se descarga al
// abrir esta vista, no al entrar al sistema.
const GraficaECharts = lazy(() => import('./GraficaECharts'))

// Rango máximo (en días) para la agrupación cada 5 minutos: un mes (31 días
// para cubrir cualquier mes). Son 288 lecturas por día y fase, así que un mes
// con tres fases llega a unos 26,800 valores.
const MAX_DIAS_CRUDO = 31

// Periodos mínimos que se muestran al acercarse a la gráfica.
const MIN_PERIODOS_VENTANA = 4

// Caracteres de la clave del periodo que corresponden a la fecha del evento:
// 10 = "yyyy-MM-dd", 7 = "yyyy-MM", 4 = "yyyy". Las semanas no están aquí: se
// ubican con los días que abarca cada periodo (desde/hasta).
const PREFIJO_FECHA = {
  crudo: 10,
  energia5m: 10,
  hora: 10,
  dia: 10,
  mes: 7,
  anio: 7,
  totalHora: 10,
  totalDia: 10,
  totalMes: 7,
  totalAnio: 4,
}

/** Índices de los periodos que caen en la fecha yyyy-MM-dd (vacío si no se puede ubicar). */
function indicesDeFecha(fecha, agrupacion, periodos) {
  const largo = PREFIJO_FECHA[agrupacion]
  // Semanas: el periodo cuyo rango de días incluye la fecha.
  if (!largo) return periodos.flatMap((p, i) => (p.desde && p.desde <= fecha && fecha <= p.hasta ? [i] : []))
  const prefijo = fecha.slice(0, largo)
  return periodos.flatMap((p, i) => (p.clave.startsWith(prefijo) ? [i] : []))
}

/** Fecha local en formato yyyy-MM-dd (el que usan <input type="date"> y la API). */
function fechaISO(fecha) {
  const d = (n) => String(n).padStart(2, '0')
  return `${fecha.getFullYear()}-${d(fecha.getMonth() + 1)}-${d(fecha.getDate())}`
}

/** Días entre dos fechas yyyy-MM-dd, contando ambos extremos. */
function diasEnRango(inicio, fin) {
  return Math.round((new Date(fin) - new Date(inicio)) / 86_400_000) + 1
}

/** Filtros iniciales: sin medidor elegido; voltaje, fase A, promedio por hora de los últimos 7 días. */
function filtrosIniciales() {
  const hoy = new Date()
  const haceSeisDias = new Date(hoy)
  haceSeisDias.setDate(hoy.getDate() - 6)
  return {
    idMedidor: null,
    idVar5M: null,
    fases: [1],
    fechaInicio: fechaISO(haceSeisDias),
    fechaFin: fechaISO(hoy),
    agrupacion: 'hora',
  }
}

/** Mensaje de error de los filtros, o null si son válidos. */
function validarFiltros({ idMedidor, idVar5M, fases, fechaInicio, fechaFin, agrupacion }) {
  if (!idMedidor) return 'Elige un medidor.'
  if (!idVar5M) return 'Elige una variable.'
  if (fases.length === 0) return 'Elige al menos una fase.'
  if (!fechaInicio || !fechaFin) return 'Indica la fecha inicial y la final.'
  if (fechaInicio > fechaFin) return 'La fecha inicial no puede ser posterior a la final.'
  if (buscarAgrupacion(agrupacion)?.cadaCincoMinutos && diasEnRango(fechaInicio, fechaFin) > MAX_DIAS_CRUDO) {
    return `Para lecturas cada 5 minutos el rango máximo es de ${MAX_DIAS_CRUDO} días.`
  }
  return null
}

// Celda "Lecturas" de un periodo de energía: cuántas lecturas de 5 minutos
// forman su total frente a las que tendría completo ("12/12" por hora,
// "288/288" por día, "2,016/2,016" por semana; las esperadas las manda el
// backend). En ámbar si el periodo está incompleto o no tiene datos.
function CeldaLecturas({ serie, clave }) {
  const lecturas = serie.lecturas.get(clave)
  const esperadas = serie.esperadas.get(clave)
  const sinDatos = serie.valores.get(clave) == null
  const incompleto = sinDatos || (esperadas != null && lecturas < esperadas)
  let texto = '—'
  if (sinDatos) texto = 'Sin datos'
  else if (lecturas != null)
    texto = esperadas ? `${lecturas.toLocaleString('es-MX')}/${esperadas.toLocaleString('es-MX')}` : lecturas.toLocaleString('es-MX')
  return (
    <td
      className={`whitespace-nowrap px-4 py-2 text-center font-mono ${incompleto ? 'font-semibold text-amber-700' : 'text-slate-500'}`}
      title={sinDatos ? 'Periodo sin datos' : incompleto ? 'Periodo incompleto' : undefined}
    >
      {texto}
    </td>
  )
}

// Muestra del color de una fase (identifica su línea en la gráfica).
function MuestraFase({ color }) {
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
}

const CLASE_TH =
  'whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wide text-verde-900'

export default function ConsultaPerfiles5M() {
  // Controladores RF con sus medidores, para el selector de medidor.
  const [controladores, setControladores] = useState([])
  // Catálogo de variables: el de respaldo hasta que responda GET /Vars5M.
  const [variables, setVariables] = useState(VARIABLES_5M)
  // Filtros que se están editando en el formulario.
  const [filtros, setFiltros] = useState(() => filtrosIniciales())
  // Filtros de la consulta aplicada (null = todavía no se consulta); un
  // objeto nuevo vuelve a consultar.
  const [consulta, setConsulta] = useState(null)
  // Resultado de la última consulta: filtros usados, series por fase,
  // periodos y aviso de "sin datos".
  const [resultado, setResultado] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(null)
  // Tramo visible de la gráfica: { desde, hasta } (índices de periodos) o null = todo.
  const [ventana, setVentana] = useState(null)
  // Eventos registrados (todos) y catálogo de eventos para su descripción.
  const [registros, setRegistros] = useState([])
  const [catalogoEventos, setCatalogoEventos] = useState([])
  const [errorEventos, setErrorEventos] = useState(null)
  // Exportación a Excel en curso y su error (no borra el resultado en pantalla).
  const [exportando, setExportando] = useState(false)
  const [errorExportar, setErrorExportar] = useState(null)

  // Carga de los medidores. La vista empieza vacía (sin medidor elegido ni
  // consulta), para que al volver a iniciar sesión no aparezcan datos de una
  // consulta anterior; no se consulta hasta que el usuario presiona Consultar.
  useEffect(() => {
    const controlador = new AbortController()

    listarControladoresRF({ signal: controlador.signal })
      .then((lista) => {
        setControladores(lista)
        if (!lista.some((c) => c.medidores.length > 0)) setError('No hay medidores registrados.')
        setCargando(false)
      })
      .catch((err) => {
        if (err.name === 'AbortError') return
        setError(err.message)
        setCargando(false)
      })

    return () => controlador.abort()
  }, [])

  // Catálogo de variables desde el WebService. Si falla (p. ej. la base de
  // datos aún no tiene la columna `fases`), se queda el de respaldo.
  useEffect(() => {
    const controlador = new AbortController()

    listarVariables5M({ signal: controlador.signal })
      .then((lista) => {
        if (lista.length > 0) setVariables(lista)
      })
      .catch((err) => {
        if (err.name !== 'AbortError') console.warn('Vars5M no disponible; se usa el catálogo de respaldo.', err)
      })

    return () => controlador.abort()
  }, [])

  // Consulta al WebService cada vez que cambia la consulta aplicada. El
  // AbortController cancela las peticiones anteriores si el usuario lanza
  // otra o sale de la vista antes de que respondan.
  useEffect(() => {
    if (!consulta) return undefined
    const controlador = new AbortController()
    const { signal } = controlador

    consultarFases(consulta, { signal })
      .then((datos) => {
        setResultado({ filtros: consulta, ...datos })
        // Cada consulta nueva empieza mostrando todos los periodos.
        setVentana(null)
      })
      .catch((err) => {
        if (err.name === 'AbortError') return
        setError(err.message)
        setResultado(null)
      })
      .finally(() => {
        if (!signal.aborted) setCargando(false)
      })

    return () => controlador.abort()
  }, [consulta])

  // Eventos registrados: se vuelven a pedir con cada consulta para incluir los
  // recientes. Van aparte de las mediciones para que un fallo aquí no impida
  // ver la gráfica.
  useEffect(() => {
    if (!consulta) return undefined
    const controlador = new AbortController()
    const { signal } = controlador

    Promise.all([listarRegistros({ signal }), listarEventos({ signal })])
      .then(([listaRegistros, listaEventos]) => {
        setRegistros(listaRegistros)
        setCatalogoEventos(listaEventos)
        setErrorEventos(null)
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setErrorEventos(err.message)
      })

    return () => controlador.abort()
  }, [consulta])

  // Aplica unos filtros (nuevo objeto, para repetir la consulta aunque sean iguales).
  const consultar = (filtrosConsulta) => {
    const errorFiltros = validarFiltros(filtrosConsulta)
    if (errorFiltros) {
      setError(errorFiltros)
      return
    }
    setCargando(true)
    setError(null)
    // Los totales de energía solo existen en la fase A.
    const { energia } = buscarAgrupacion(filtrosConsulta.agrupacion)
    setConsulta({ ...filtrosConsulta, ...(energia ? { fases: [1] } : {}) })
  }

  const cambiar = (campo, convertir = (v) => v) => (e) => {
    setFiltros((prev) => ({ ...prev, [campo]: convertir(e.target.value) }))
  }

  // Fases en que se mide la variable elegida (1 = solo A).
  const fasesVariable = variables.find((v) => v.id === filtros.idVar5M)?.fases ?? FASES.length

  // Agrupaciones que se ofrecen para la variable elegida: con energía solo
  // aparecen los totales (por hora, día, semana, mes o año). La agrupación
  // elegida se ajusta a ellas (p. ej. si el catálogo de GET /Vars5M llega
  // después y la variable resulta ser de energía).
  const variableElegida = variables.find((v) => v.id === filtros.idVar5M)
  const agrupacionesVariable = agrupacionesPara(variableElegida)
  const agrupacionElegida = agrupacionCompatible(filtros.agrupacion, variableElegida)

  // Al elegir una variable de una sola fase, solo queda marcada la A. Si la
  // agrupación elegida no aplica a la nueva variable, se cambia por su
  // equivalente (p. ej. "Promedio por día" ↔ "Total por día").
  const cambiarVariable = (e) => {
    const idVar5M = Number(e.target.value)
    const nueva = variables.find((v) => v.id === idVar5M)
    const fases = nueva?.fases ?? FASES.length
    setFiltros((prev) => ({
      ...prev,
      idVar5M,
      fases: fases === 1 ? [1] : prev.fases,
      agrupacion: agrupacionCompatible(prev.agrupacion, nueva),
    }))
  }


  // Marca o desmarca una fase; se guardan en orden A, B, C.
  const alternarFase = (id) => (e) => {
    setFiltros((prev) => ({
      ...prev,
      fases: FASES.map((f) => f.id).filter((f) => (f === id ? e.target.checked : prev.fases.includes(f))),
    }))
  }

  const alEnviar = (e) => {
    e.preventDefault()
    consultar({ ...filtros, agrupacion: agrupacionElegida })
  }

  // Datos de la consulta mostrada (no de los filtros que se estén editando).
  const variable = resultado && variables.find((v) => v.id === resultado.filtros.idVar5M)
  const unidad = variable?.unidad ?? ''
  const periodos = resultado?.periodos ?? []
  const medidor =
    resultado && controladores.flatMap((c) => c.medidores).find((m) => m.id === resultado.filtros.idMedidor)
  const agrupacion = resultado?.filtros.agrupacion
  const nombreAgrupacion = resultado && buscarAgrupacion(agrupacion).nombre
  // Qué es cada valor mostrado (Lectura, Promedio o Total).
  const { tipoValor = 'Valor' } = (resultado && buscarAgrupacion(agrupacion)) || {}

  // Tramo visible (la ventana de navegación, o todos los periodos).
  const desde = ventana?.desde ?? 0
  const hasta = ventana?.hasta ?? periodos.length - 1
  const tamVentana = hasta - desde + 1
  const periodosVisibles = periodos.slice(desde, hasta + 1)

  // Energía (kWh, kVARh): la gráfica va en barras y, en el Excel, cada periodo
  // es un total real (suma de sus registros de 5 minutos), por eso el archivo
  // agrega la columna Total.
  const esEnergia = unidad.endsWith('h')
  const conTotal = Boolean(resultado && buscarAgrupacion(agrupacion).energia)

  // Una serie por fase consultada: nombre, color y valores por periodo.
  const series = (resultado?.series ?? []).map(({ fase, puntos }) => {
    const { nombre, color } = FASES.find((f) => f.id === fase)
    return {
      id: fase,
      nombre: `Fase ${nombre}`,
      color,
      valores: new Map(puntos.map((p) => [p.clave, p.valor])),
      // Lecturas de 5 minutos de cada periodo y las que tendría completo (solo energía).
      lecturas: new Map(puntos.map((p) => [p.clave, p.lecturas])),
      esperadas: new Map(puntos.map((p) => [p.clave, p.esperadas])),
    }
  })
  const variasFases = series.length > 1
  // Columna "Lecturas": solo en energía, que se mide en una sola fase.
  // "Cada 5 minutos" no la lleva: cada punto es un solo registro.
  const conLecturas = conTotal && series.length === 1 && !buscarAgrupacion(agrupacion).sinLecturas
  // Todas las columnas de la tabla van centradas y repartidas a lo ancho (lo pidió el usuario).
  const alineacionValor = 'text-center'

  // Eventos registrados del medidor consultado dentro del rango de fechas, con
  // los periodos de la gráfica que abarca su día (vacío si no se puede ubicar).
  const textoEvento = (idEvento) => {
    const evento = catalogoEventos.find((e) => e.id === idEvento)
    return evento ? `${evento.numEvento} – ${evento.descripcion}` : `Evento ID ${idEvento}`
  }
  const eventosDelRango =
    resultado && medidor
      ? registros
          .filter(
            (r) =>
              r.idMedidor === medidor.id &&
              r.idCtrlRF === medidor.idCtrlRF &&
              r.fecha >= resultado.filtros.fechaInicio &&
              r.fecha <= resultado.filtros.fechaFin,
          )
          .map((r) => ({ ...r, texto: textoEvento(r.idEvento), indices: indicesDeFecha(r.fecha, agrupacion, periodos) }))
      : []
  // Bandas de la gráfica: los periodos que abarca cada evento (sobre todos
  // los periodos, porque ECharts maneja su propio zoom).
  const marcadores = eventosDelRango
    .filter((e) => e.indices.length > 0)
    .map((e) => ({ inicio: e.indices[0], fin: e.indices[e.indices.length - 1], texto: `${e.texto} (${e.fecha})` }))

  // Descarga el reporte de Excel de lo consultado (todos los periodos, no
  // solo el tramo acercado). El módulo se carga solo al exportar.
  const exportar = async () => {
    setExportando(true)
    setErrorExportar(null)
    try {
      const { exportarExcel5M } = await import('../../services/exportarExcel5M')
      const controlador = controladores.find((c) => c.medidores.some((m) => m.id === resultado.filtros.idMedidor))
      await exportarExcel5M({
        medidor: medidor?.descripcion || `Medidor #${resultado.filtros.idMedidor}`,
        controlador: controlador?.nombre || (controlador ? `Controlador #${controlador.id}` : ''),
        variable,
        filtros: resultado.filtros,
        agrupacion: nombreAgrupacion,
        esTotal: conTotal,
        periodos,
        series,
      })
    } catch (err) {
      console.error('No se pudo generar el Excel.', err)
      setErrorExportar(`No se pudo generar el archivo de Excel: ${err.message}`)
    } finally {
      setExportando(false)
    }
  }

  // ── Navegación de la gráfica ──
  // Fija el tramo visible ajustándolo a los límites; si abarca todo, se quita.
  const fijarVentana = (inicio, tam) => {
    const total = periodos.length
    const tamano = Math.min(Math.max(Math.round(tam), Math.min(MIN_PERIODOS_VENTANA, total)), total)
    if (tamano >= total) {
      setVentana(null)
      return
    }
    const d = Math.min(Math.max(Math.round(inicio), 0), total - tamano)
    setVentana({ desde: d, hasta: d + tamano - 1 })
  }
  // Contenedor de la gráfica, para desplazar la vista hasta ella desde la tabla de eventos.
  const graficaRef = useRef(null)
  // Acerca la gráfica al día de un evento, con un margen a cada lado para ver
  // el contexto, y sube la vista hasta la gráfica (la tabla queda debajo).
  const verEvento = (e) => {
    graficaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const inicio = e.indices[0]
    const tam = e.indices[e.indices.length - 1] - inicio + 1
    const margen = Math.max(2, Math.round(tam / 2))
    fijarVentana(inicio - margen, tam + 2 * margen)
  }

  return (
    // El scroll lo da el área de contenido del LayoutSistema.
    <div className="flex flex-col gap-4">
      {/* ── Filtros de la consulta ── */}
      <form
        noValidate
        onSubmit={alEnviar}
        className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
      >
        <div className="mb-5">
          <TituloSeccion
            Icono={ChartLine}
            titulo="Perfiles 5 minutales"
            subtitulo="Mediciones de cinco minutos de un medidor, por variable, fase y periodo."
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Medidor
            <select
              value={filtros.idMedidor ?? ''}
              onChange={cambiar('idMedidor', Number)}
              disabled={controladores.length === 0}
              className={claseControl()}
            >
              {controladores.length === 0 ? (
                <option value="">Cargando medidores…</option>
              ) : (
                <option value="" disabled>
                  Elige un medidor
                </option>
              )}
              {/* Medidores agrupados por su controlador RF. */}
              {controladores
                .filter((c) => c.medidores.length > 0)
                .map((c) => (
                  <optgroup key={c.id} label={c.nombre || `Controlador #${c.id}`}>
                    {c.medidores.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.descripcion || `Medidor #${m.id}`}
                      </option>
                    ))}
                  </optgroup>
                ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Variable
            <select value={filtros.idVar5M ?? ''} onChange={cambiarVariable} className={claseControl()}>
              <option value="" disabled>
                Elige una variable
              </option>
              {variables.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nombre}
                  {v.unidad && ` (${v.unidad})`}
                </option>
              ))}
            </select>
          </label>
          {/* Fases: una, dos o las tres (casillas con el color de su línea).
              En variables de una sola fase, B y C quedan deshabilitadas. */}
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-medium text-slate-700">Fases</legend>
            <div className="flex h-[38px] items-center gap-2">
              {FASES.map((f) => (
                <label
                  key={f.id}
                  title={f.id > fasesVariable ? 'Esta variable se mide solo en la fase A.' : undefined}
                  className="flex h-full flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white text-sm text-slate-700 has-[:checked]:border-azul-600 has-[:checked]:bg-azul-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-azul-600 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-40"
                >
                  <input
                    type="checkbox"
                    checked={filtros.fases.includes(f.id)}
                    onChange={alternarFase(f.id)}
                    disabled={f.id > fasesVariable}
                    className="sr-only"
                  />
                  <MuestraFase color={f.color} />
                  {f.nombre}
                </label>
              ))}
            </div>
          </fieldset>
          {/* Rango de fechas con un solo calendario; ocupa dos columnas en pantallas anchas. */}
          <div className="xl:col-span-2">
            <SelectorRangoFechas
              desde={filtros.fechaInicio}
              hasta={filtros.fechaFin}
              onCambiar={(fechaInicio, fechaFin) => setFiltros((prev) => ({ ...prev, fechaInicio, fechaFin }))}
              maxDias={buscarAgrupacion(agrupacionElegida)?.cadaCincoMinutos ? MAX_DIAS_CRUDO : undefined}
            />
          </div>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Agrupación
            <select value={agrupacionElegida} onChange={cambiar('agrupacion')} className={claseControl()}>
              {agrupacionesVariable.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-5 flex justify-end">
          <button
            type="submit"
            disabled={cargando}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-azul-700 px-6 py-2.5 font-semibold text-white shadow-sm transition-all duration-200 hover:bg-azul-800 hover:shadow-md active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            {cargando ? 'Consultando…' : 'Consultar'}
          </button>
        </div>
      </form>

      {/* ── Mensajes de estado ── */}
      {error && <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {/* Aviso de "sin datos" del backend: en ámbar para que se note, sin
          confundirse con los errores (rojo). */}
      {!error && resultado?.mensaje && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-800">
          {resultado.mensaje}
        </div>
      )}

      {/* ── Resultado ── */}
      {!error && periodos.length > 0 && (
        <>
          <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {medidor?.descripcion || `Medidor #${resultado.filtros.idMedidor}`} · {variable.nombre} ·{' '}
                {variasFases ? series.map((s) => s.nombre).join(', ') : series[0].nombre}
              </h3>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs text-slate-500">
                  {nombreAgrupacion} · {resultado.filtros.fechaInicio} a {resultado.filtros.fechaFin} ·{' '}
                  {periodos.length} {periodos.length === 1 ? 'periodo' : 'periodos'}
                </span>
                {/* Botón principal (azul) para que la descarga del reporte se distinga. */}
                <BotonPrimario
                  Icono={FileSpreadsheet}
                  onClick={exportar}
                  disabled={exportando}
                  title="Descargar el reporte de esta consulta en Excel"
                >
                  {exportando ? 'Generando…' : 'Exportar a Excel'}
                </BotonPrimario>
              </div>
            </div>
            {errorExportar && (
              <div className="mb-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{errorExportar}</div>
            )}

            {/* Aviso de que la tabla corresponde al tramo acercado. */}
            {ventana && (
              <p className="mb-3 text-xs text-slate-500">
                Tramo visible: {periodosVisibles[0].etiqueta} a{' '}
                {periodosVisibles[periodosVisibles.length - 1].etiqueta} ({tamVentana} de {periodos.length}{' '}
                periodos).
              </p>
            )}

            {/* Tramo visible o, sin zoom, cómo acercarse (el zoom se maneja en la gráfica). */}
            <p className="mb-3 text-xs text-slate-500">
              {ventana
                ? `Periodos ${desde + 1}–${hasta + 1} de ${periodos.length}`
                : 'Usa la rueda del mouse o el minimapa inferior para acercarte.'}
            </p>

            {/* Suspense muestra el aviso mientras se descarga ECharts (solo la primera vez). */}
            {/* Destino del desplazamiento de "Ver en la gráfica". */}
            <div ref={graficaRef}>
              <Suspense fallback={<p className="py-10 text-center text-sm text-slate-500">Cargando gráfica…</p>}>
                <GraficaECharts
                  periodos={periodos}
                  seriesCrudas={resultado.series}
                  unidad={unidad}
                  tipoValor={tipoValor}
                  comoBarras={esEnergia}
                  marcadores={marcadores}
                  ventana={ventana}
                  onCambiarVentana={setVentana}
                />
              </Suspense>
            </div>
          </section>

          {/* Eventos registrados del medidor en el rango consultado. */}
          <section className="rounded-xl border border-gray-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-900">
                Eventos registrados
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Eventos del medidor entre {resultado.filtros.fechaInicio} y {resultado.filtros.fechaFin}. Se
                registran por día (sin hora): en el carril «Eventos» bajo la gráfica se marca el periodo que
                incluye ese día (el día completo, la semana o el mes), con el número de eventos.
              </p>
            </div>
            {errorEventos && (
              <div className="m-6 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                No se pudieron cargar los eventos: {errorEventos}
              </div>
            )}
            {!errorEventos && eventosDelRango.length === 0 && (
              <p className="px-6 py-4 text-sm text-slate-500">
                No hay eventos registrados para este medidor en el rango consultado.
              </p>
            )}
            {!errorEventos && eventosDelRango.length > 0 && (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-verde-50 border-b-2 border-verde-500">
                    <tr>
                      {['Fecha', 'Evento', 'Consumo', ''].map((titulo) => (
                        <th key={titulo} scope="col" className={`${CLASE_TH} text-left`}>
                          {titulo}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {eventosDelRango.map((e) => (
                      <tr key={`${e.idEvento}-${e.fecha}`} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap px-4 py-2 font-mono text-slate-700">{e.fecha}</td>
                        <td className="px-4 py-2 text-slate-900">{e.texto}</td>
                        <td className="px-4 py-2 font-mono text-slate-700">{formatoValor(e.consumo)}</td>
                        <td className="whitespace-nowrap px-4 py-2 text-right">
                          {e.indices.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => verEvento(e)}
                              className="cursor-pointer rounded-md border border-azul-700 px-3 py-1.5 text-xs font-semibold text-azul-700 transition-colors hover:bg-azul-700 hover:text-white"
                            >
                              Ver en la gráfica
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {agrupacion === 'semana' || agrupacion === 'totalSemana' ? 'Sin mediciones esa semana' : 'Sin mediciones ese día'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Tabla de valores con scroll propio (las lecturas crudas pueden ser miles). */}
          <section className="rounded-xl border border-gray-200 bg-white shadow-sm">
            {/* La unidad va aquí y no en cada columna: "Fase A (A)" se confundía
                con la fase A cuando la variable se mide en amperes. */}
            <div className="border-b border-slate-200 px-6 py-3 text-sm font-semibold text-slate-900">
              {tipoValor} de {variable.nombre.charAt(0).toLowerCase() + variable.nombre.slice(1)}
              {unidad && <span className="font-normal text-slate-500"> ({unidad})</span>}
              <span className="ml-2 font-normal text-slate-500">· {nombreAgrupacion}</span>
            </div>
            <div className="max-h-96 overflow-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="sticky top-0 bg-verde-50 border-b-2 border-verde-500">
                  <tr>
                    {/* Número de fila, para ver cuántos registros trajo la consulta. */}
                    <th scope="col" className={`${CLASE_TH} w-16 text-center`}>
                      #
                    </th>
                    <th scope="col" className={`${CLASE_TH} text-center`}>
                      Periodo
                    </th>
                    {series.map((s) => (
                      <th key={s.id} scope="col" className={`${CLASE_TH} ${alineacionValor}`}>
                        {variasFases ? (
                          <span className="inline-flex items-center gap-1.5">
                            <MuestraFase color={s.color} />
                            {s.nombre}
                          </span>
                        ) : (
                          tipoValor
                        )}
                      </th>
                    ))}
                    {conLecturas && (
                      <th
                        scope="col"
                        className={`${CLASE_TH} text-center`}
                        title="Lecturas de 5 minutos que forman el total del periodo"
                      >
                        Lecturas
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {periodosVisibles.map((p, i) => (
                    <tr key={p.clave} className="hover:bg-slate-50">
                      {/* Número dentro de toda la consulta, aunque la gráfica muestre solo una parte. */}
                      <td className="whitespace-nowrap px-4 py-2 text-center font-mono tabular-nums text-slate-500">
                        {(desde + i + 1).toLocaleString('es-MX')}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-center font-mono text-slate-700">{p.etiqueta}</td>
                      {series.map((s) => (
                        <td key={s.id} className={`whitespace-nowrap px-4 py-2 font-mono text-slate-900 ${alineacionValor}`}>
                          {formatoValor(s.valores.get(p.clave))}
                        </td>
                      ))}
                      {conLecturas && <CeldaLecturas serie={series[0]} clave={p.clave} />}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
