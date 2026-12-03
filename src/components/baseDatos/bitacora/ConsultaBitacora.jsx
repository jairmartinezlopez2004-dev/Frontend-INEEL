/**
 * ConsultaBitacora.jsx
 * ---------------------------------------------------------------------------
 * Módulo "Bitácora API" de Base de Datos (configuración): muestra el log del
 * backend para revisar los movimientos del sistema (inicios de sesión,
 * consultas, cambios en la base de datos, conexiones al medidor y errores).
 *
 * Rol en el sistema:
 * - Solo para el SuperAdministrador (la ruta y la opción del menú no existen
 *   para otros roles). Es de consulta: no modifica nada.
 * - Con el calendario se elige un día o un rango de días (hasta 366); el
 *   encabezado del calendario permite saltar a otro mes o año. También se
 *   puede filtrar por tipo de entrada y por texto (un correo, un medidor…).
 * - El backend pagina los resultados (100 por página); los botones
 *   Anterior / Siguiente piden la página con los mismos filtros aplicados.
 */
import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import { ChevronLeft, ChevronRight, ScrollText, Search } from 'lucide-react'
import TituloSeccion from '../../common/TituloSeccion'
import SelectorRangoFechas from '../../common/SelectorRangoFechas'
import { claseControl } from '../../common/clasesFormulario'
import { buscarBitacora, ENTRADAS_POR_PAGINA, MAX_DIAS_BITACORA } from '../../../services/bitacoraService'

// Tipos de entrada del log, con su nombre y el color de su etiqueta.
const NIVELES = {
  INF: { nombre: 'Información', clase: 'bg-azul-50 text-azul-800 ring-azul-200' },
  WRN: { nombre: 'Advertencia', clase: 'bg-amber-50 text-amber-800 ring-amber-200' },
  ERR: { nombre: 'Error', clase: 'bg-red-50 text-red-700 ring-red-200' },
  FTL: { nombre: 'Fatal', clase: 'bg-red-600 text-white ring-red-600' },
}

/** "2026-12-02 11:03:56" -> "02/12/2026 11:03:56". */
function formatearFechaHora(fechaHora) {
  const [fecha, hora] = fechaHora.split(' ')
  return `${fecha.split('-').reverse().join('/')} ${hora ?? ''}`.trim()
}

/** Filtros iniciales: el día de hoy, todos los tipos, lo más reciente primero. */
function filtrosIniciales() {
  const hoy = format(new Date(), 'yyyy-MM-dd')
  return { desde: hoy, hasta: hoy, nivel: '', buscar: '', orden: 'recientes' }
}

export default function ConsultaBitacora() {
  // Filtros del formulario (lo que el usuario va eligiendo).
  const [filtros, setFiltros] = useState(filtrosIniciales)
  // Filtros de la última consulta y página pedida; cambiarlos dispara la petición.
  const [consulta, setConsulta] = useState(() => ({ ...filtrosIniciales(), pagina: 1 }))
  const [resultado, setResultado] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(null)

  // Pide la página al backend cada vez que cambia la consulta (incluida la
  // carga inicial con el día de hoy). Se cancela si el usuario sale de la vista.
  // `cargando` se activa en `pedir`, al cambiar la consulta.
  useEffect(() => {
    const controlador = new AbortController()
    buscarBitacora(consulta, { signal: controlador.signal })
      .then(setResultado)
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setError(err.message)
          setResultado(null)
        }
      })
      .finally(() => {
        if (!controlador.signal.aborted) setCargando(false)
      })
    return () => controlador.abort()
  }, [consulta])

  const cambiar = (campo) => (e) => setFiltros((prev) => ({ ...prev, [campo]: e.target.value }))
  // Cambia la consulta (lo que dispara la petición) y marca que se está cargando.
  const pedir = (actualizar) => {
    setCargando(true)
    setError(null)
    setConsulta(actualizar)
  }
  const consultar = (e) => {
    e.preventDefault()
    pedir({ ...filtros, pagina: 1 })
  }
  const irAPagina = (pagina) => pedir((prev) => ({ ...prev, pagina }))
  // El orden se aplica en cuanto se cambia (sin esperar a "Consultar"): si no,
  // la tabla seguía en el orden anterior y parecía estar al revés.
  const cambiarOrden = (e) => {
    const nuevos = { ...filtros, orden: e.target.value }
    setFiltros(nuevos)
    pedir({ ...nuevos, pagina: 1 })
  }

  const entradas = resultado?.entradas ?? []
  const totalPaginas = resultado?.totalPaginas ?? 0
  const rangoConsultado =
    consulta.desde === consulta.hasta
      ? formatearFechaHora(consulta.desde)
      : `${formatearFechaHora(consulta.desde)} al ${formatearFechaHora(consulta.hasta)}`

  return (
    <div className="flex flex-col gap-6">
      {/* Filtros de la consulta. */}
      <form onSubmit={consultar} className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <TituloSeccion
          Icono={ScrollText}
          titulo="Bitácora API"
          subtitulo="Movimientos registrados por el sistema: inicios de sesión, consultas, cambios y errores."
        />
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          <div className="xl:col-span-2">
            <SelectorRangoFechas
              etiqueta="Día o rango de días"
              desde={filtros.desde}
              hasta={filtros.hasta}
              onCambiar={(desde, hasta) => setFiltros((prev) => ({ ...prev, desde, hasta }))}
              maxDias={MAX_DIAS_BITACORA}
            />
          </div>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Tipo
            <select value={filtros.nivel} onChange={cambiar('nivel')} className={claseControl()}>
              <option value="">Todos</option>
              {Object.entries(NIVELES).map(([clave, { nombre }]) => (
                <option key={clave} value={clave}>
                  {nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Contiene el texto
            <input
              type="search"
              value={filtros.buscar}
              onChange={cambiar('buscar')}
              maxLength={200}
              placeholder="Correo, medidor, ruta…"
              className={claseControl()}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Orden
            <select value={filtros.orden} onChange={cambiarOrden} className={claseControl()}>
              <option value="recientes">Más recientes primero</option>
              <option value="antiguos">Más antiguos primero</option>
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

      {/* Resultados. */}
      <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <p className="text-sm text-slate-600">
            {resultado ? (
              <>
                <span className="font-semibold text-slate-800">{resultado.total.toLocaleString('es-MX')}</span>{' '}
                {resultado.total === 1 ? 'entrada' : 'entradas'} del {rangoConsultado}
              </>
            ) : (
              `Bitácora API del ${rangoConsultado}`
            )}
          </p>
          {totalPaginas > 1 && (
            <Paginacion pagina={consulta.pagina} totalPaginas={totalPaginas} cargando={cargando} onIr={irAPagina} />
          )}
        </div>

        {error && (
          <div className="m-6 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>
        )}
        {cargando && !resultado && <p className="px-6 py-4 text-sm text-slate-500">Cargando bitácora…</p>}
        {!cargando && !error && entradas.length === 0 && (
          <p className="px-6 py-4 text-sm text-slate-500">No hay movimientos con esos filtros.</p>
        )}

        {entradas.length > 0 && (
          <div className={`overflow-x-auto transition-opacity ${cargando ? 'opacity-50' : ''}`}>
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="border-b-2 border-verde-500 bg-verde-50">
                <tr>
                  {['#', 'Fecha y hora', 'Tipo', 'Movimiento'].map((col) => (
                    <th
                      key={col}
                      scope="col"
                      className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-verde-900"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entradas.map((entrada, i) => {
                  const numero = (consulta.pagina - 1) * ENTRADAS_POR_PAGINA + i + 1
                  const nivel = NIVELES[entrada.nivel]
                  return (
                    <tr key={numero} className="align-top hover:bg-slate-50">
                      <td className="w-16 px-4 py-2.5 tabular-nums text-slate-400">{numero}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-700">
                        {formatearFechaHora(entrada.fechaHora)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${
                            nivel?.clase ?? 'bg-slate-50 text-slate-700 ring-slate-200'
                          }`}
                        >
                          {nivel?.nombre ?? (entrada.nivel || '—')}
                        </span>
                      </td>
                      {/* pre-wrap: los errores traen varias líneas con el detalle de la excepción. */}
                      <td className="whitespace-pre-wrap break-words px-4 py-2.5 font-mono text-xs text-slate-800">
                        {entrada.mensaje}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPaginas > 1 && (
          <div className="flex justify-end border-t border-slate-200 px-6 py-3">
            <Paginacion pagina={consulta.pagina} totalPaginas={totalPaginas} cargando={cargando} onIr={irAPagina} />
          </div>
        )}
      </div>
    </div>
  )
}

// Botones Anterior / Siguiente con el número de página.
function Paginacion({ pagina, totalPaginas, cargando, onIr }) {
  const clase =
    'inline-flex cursor-pointer items-center gap-1 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40'
  return (
    <div className="flex items-center gap-3">
      <button type="button" className={clase} disabled={cargando || pagina <= 1} onClick={() => onIr(pagina - 1)}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Anterior
      </button>
      <span className="text-sm tabular-nums text-slate-600">
        Página {pagina} de {totalPaginas}
      </span>
      <button
        type="button"
        className={clase}
        disabled={cargando || pagina >= totalPaginas}
        onClick={() => onIr(pagina + 1)}
      >
        Siguiente
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  )
}
