/**
 * VentanaLogRecolector.jsx
 * ---------------------------------------------------------------------------
 * Ventana del botón «Ver logs» de la Bitácora de Recolección: muestra, en
 * crudo (tal cual está en el archivo), el log que escribió el programa
 * recolector el día elegido.
 *
 * Rol en el sistema:
 * - Tiene su propio selector de día, armado con los archivos de log que de
 *   verdad existen (GET /LogsRecolector/fechas), porque el recolector puede
 *   tener logs de días que la bitácora (ResumenRecoleccion) no tiene.
 * - Abre en el día elegido en la bitácora si tiene log; si no, en el log más
 *   reciente.
 * - El padre la monta solo mientras está abierta; al montarse pide la lista y
 *   el archivo con logsRecolectorService, así cada vez que se abre se ve lo
 *   último que haya escrito el recolector.
 * - Si un día no tiene archivo, el backend responde 404 y se muestra su aviso.
 * - Usa el <dialog> nativo como ConfirmDialog: oscurece el fondo, bloquea la
 *   página y se cierra con Esc, con el botón «Cerrar» o con un clic fuera.
 */
import { useEffect, useId, useRef, useState } from 'react'
import { FileText, X } from 'lucide-react'
import { claseControl } from '../../common/clasesFormulario'
import { obtenerFechasLogRecolector, obtenerLogRecolector } from '../../../services/logsRecolectorService'

/** "2026-12-02" -> "02/12/2026". */
const formatearFecha = (fecha) => fecha.split('-').reverse().join('/')

// Props:
// - fechaInicial: día elegido en la bitácora ("AAAA-MM-DD"); se usa si tiene log.
// - onCerrar: callback al cerrar (botón, tecla Esc o clic fuera); el padre la desmonta.
export default function VentanaLogRecolector({ fechaInicial, onCerrar }) {
  const dialogRef = useRef(null)
  const idTitulo = useId()
  // Días con archivo de log (null mientras se cargan) y día mostrado.
  const [fechas, setFechas] = useState(null)
  const [dia, setDia] = useState(null)
  const [errorFechas, setErrorFechas] = useState(null)

  // Se abre como modal en cuanto se monta.
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog.open) dialog.showModal()
  }, [])

  // Lista de días con log (del más reciente al más antiguo).
  useEffect(() => {
    const controlador = new AbortController()
    obtenerFechasLogRecolector({ signal: controlador.signal })
      .then((lista) => {
        const dias = Array.isArray(lista) ? lista : []
        setFechas(dias)
        setDia(dias.includes(fechaInicial) ? fechaInicial : (dias[0] ?? null))
      })
      .catch((err) => {
        if (err.name === 'AbortError') return
        setFechas([])
        setErrorFechas(err.message)
      })
    return () => controlador.abort()
  }, [fechaInicial])

  // Esc dispara "cancel"; el padre decide el cierre vía `abierto`.
  const manejarEsc = (e) => {
    e.preventDefault()
    onCerrar()
  }
  // Un clic sobre el fondo oscuro llega con target = el propio <dialog>.
  const manejarClicFondo = (e) => {
    if (e.target === dialogRef.current) onCerrar()
  }

  return (
    <dialog
      ref={dialogRef}
      onCancel={manejarEsc}
      onClick={manejarClicFondo}
      aria-labelledby={idTitulo}
      className="m-auto h-[85vh] w-[95vw] max-w-6xl rounded-xl bg-white p-0 shadow-xl backdrop:bg-azul-950/50"
    >
      <div className="flex h-full flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-3">
          <h2 id={idTitulo} className="inline-flex items-center gap-2 font-semibold text-slate-800">
            <FileText className="h-5 w-5 text-azul-700" aria-hidden="true" />
            Log del recolector
          </h2>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              Día
              <select
                value={dia ?? ''}
                onChange={(e) => setDia(e.target.value)}
                disabled={!fechas?.length}
                className={`${claseControl()} w-40`}
              >
                {fechas?.map((f) => (
                  <option key={f} value={f}>
                    {formatearFecha(f)}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={onCerrar}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-azul-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-azul-800"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Cerrar
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-auto bg-slate-50">
          {fechas === null && <p className="p-5 text-sm text-slate-500">Buscando logs…</p>}
          {errorFechas && (
            <div className="m-5 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              No se pudo obtener la lista de logs: {errorFechas}
            </div>
          )}
          {fechas?.length === 0 && !errorFechas && (
            <p className="m-5 rounded-md border border-gray-200 bg-white p-3 text-sm text-slate-600">
              No hay archivos de log en la carpeta configurada. Revise la carpeta en «Configuración del recolector».
            </p>
          )}
          {/* `key` reinicia el contenido (texto, avisos) al cambiar de día. */}
          {dia && <ContenidoLog key={dia} fecha={dia} />}
        </div>
      </div>
    </dialog>
  )
}

// Texto del log de un día, pedido al montarse (se cancela si se cambia de día antes).
function ContenidoLog({ fecha }) {
  const [texto, setTexto] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(null)
  const [sinArchivo, setSinArchivo] = useState(false)

  useEffect(() => {
    const controlador = new AbortController()
    obtenerLogRecolector(fecha, { signal: controlador.signal })
      .then(setTexto)
      .catch((err) => {
        if (err.name === 'AbortError') return
        // 404 = ese día el recolector no escribió log: es un aviso, no un error.
        if (err.httpStatus === 404) setSinArchivo(true)
        else setError(err.message)
      })
      .finally(() => {
        if (!controlador.signal.aborted) setCargando(false)
      })
    return () => controlador.abort()
  }, [fecha])

  return (
    <>
      {cargando && <p className="p-5 text-sm text-slate-500">Cargando log…</p>}
      {sinArchivo && (
        <p className="m-5 rounded-md border border-gray-200 bg-white p-3 text-sm text-slate-600">
          No hay archivo de log del recolector para el {formatearFecha(fecha)}.
        </p>
      )}
      {error && <div className="m-5 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {texto !== null && !cargando && (
        // Texto tal cual: respeta espacios y saltos; las líneas muy largas se parten.
        <pre className="whitespace-pre-wrap break-words p-5 font-mono text-sm leading-relaxed text-slate-800">
          {texto || 'El archivo está vacío.'}
        </pre>
      )}
    </>
  )
}
