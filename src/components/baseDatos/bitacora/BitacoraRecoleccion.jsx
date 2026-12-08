/**
 * BitacoraRecoleccion.jsx
 * ---------------------------------------------------------------------------
 * Módulo "Bitácora de Recolección" de Base de Datos (configuración): muestra,
 * para un día, el estado de actualización de los perfiles 5 minutales de cada
 * controlador, medidor y variable, como el reporte del servicio de
 * recolección del sistema anterior.
 *
 * Rol en el sistema:
 * - Solo para SuperAdministrador y Administrador (la ruta y la opción del
 *   menú no existen para otros roles). Es de consulta: no modifica nada.
 * - Lee la tabla ResumenRecoleccion por medio de resumenRecoleccionService:
 *   primero los días que tienen recolección (selector de fecha, el más
 *   reciente por defecto) y luego las filas del día elegido.
 * - Arriba: cuándo inició y terminó el servicio, su duración y cuántos
 *   controladores tienen todos sus medidores actualizados. Debajo, una tabla
 *   por controlador: filas = medidores (con la hora de inicio y la duración
 *   de cada corrida), columnas = variables, un cuadro de color por celda.
 * - Colores: verde = Completo, amarillo = Incompleto, rojo = Sin datos.
 *   Cada celda toma el peor resultado de sus fases y corridas del día (el
 *   detalle sale al pasar el cursor) y el encabezado del controlador el peor
 *   de todas sus celdas.
 * - Botón «Ver logs»: abre VentanaLogRecolector con el archivo de log, en
 *   crudo, que escribió el programa recolector; abre en el día elegido aquí
 *   (si tiene log) y la ventana tiene su propio selector con los días que
 *   tienen archivo.
 */
import { useEffect, useMemo, useState } from 'react'
import { ClipboardCheck, FileText } from 'lucide-react'
import TituloSeccion from '../../common/TituloSeccion'
import { claseControl } from '../../common/clasesFormulario'
import { BotonPrimario } from '../../common/Botones'
import VentanaLogRecolector from './VentanaLogRecolector'
import {
  obtenerFechasRecoleccion,
  obtenerResumenRecoleccion,
} from '../../../services/resumenRecoleccionService'

// Resultados posibles, del mejor al peor (`gravedad` sirve para tomar el peor).
// `texto` es el color de la letra sobre `barra` (oscura sobre el amarillo, que con blanco no se lee).
const RESULTADOS = {
  Completo: { nombre: 'Completo', gravedad: 0, cuadro: 'bg-verde-500', barra: 'bg-verde-600', texto: 'text-white' },
  Incompleto: { nombre: 'Incompleto', gravedad: 1, cuadro: 'bg-yellow-400', barra: 'bg-yellow-400', texto: 'text-slate-900' },
  SinDatos: { nombre: 'Sin datos', gravedad: 2, cuadro: 'bg-red-600', barra: 'bg-red-600', texto: 'text-white' },
}
// Un valor desconocido se trata como el peor caso para no ocultar un problema.
const resultadoDe = (clave) => RESULTADOS[clave] ?? RESULTADOS.SinDatos
const peor = (a, b) => (resultadoDe(b).gravedad > resultadoDe(a).gravedad ? b : a)

/** "2026-12-02" -> "02/12/2026". */
const formatearFecha = (fecha) => fecha.split('-').reverse().join('/')

/**
 * Agrupa las filas del backend: controladores -> medidores -> variables.
 * El backend manda en idCtrlRF, idMedidor e idVar5M el NOMBRE del
 * controlador, del medidor y de la variable (o el id como texto si ya no
 * existe), así que esos nombres son las llaves. Las filas llegan ordenadas
 * por número de controlador, medidor, variable y fase; se respeta ese orden.
 * Cada controlador lleva sus columnas (las variables que aparecen en él) y
 * el peor resultado de todas sus celdas; cada
 * medidor, las corridas del día (hora de inicio y duración) en orden.
 */
function agrupar(filas) {
  const controladores = new Map()
  for (const f of filas) {
    if (!controladores.has(f.idCtrlRF)) {
      controladores.set(f.idCtrlRF, {
        id: f.idCtrlRF,
        nombre: f.idCtrlRF,
        resultado: 'Completo',
        variables: new Map(),
        medidores: new Map(),
      })
    }
    const ctrl = controladores.get(f.idCtrlRF)
    ctrl.resultado = peor(ctrl.resultado, f.resultado)
    if (!ctrl.variables.has(f.idVar5M)) {
      ctrl.variables.set(f.idVar5M, { id: f.idVar5M, nombre: f.idVar5M })
    }
    if (!ctrl.medidores.has(f.idMedidor)) {
      ctrl.medidores.set(f.idMedidor, {
        id: f.idMedidor,
        nombre: f.idMedidor,
        corridas: new Map(),
        celdas: new Map(),
      })
    }
    const medidor = ctrl.medidores.get(f.idMedidor)
    // El servicio puede correr varias veces el mismo día: una corrida por hora de inicio.
    medidor.corridas.set(f.horaInicioRec, f.duracionRec)
    const celda = medidor.celdas.get(f.idVar5M) ?? { resultado: 'Completo', registros: [] }
    celda.resultado = peor(celda.resultado, f.resultado)
    celda.registros.push(f)
    medidor.celdas.set(f.idVar5M, celda)
  }
  return [...controladores.values()].map((c) => ({
    ...c,
    variables: [...c.variables.values()],
    medidores: [...c.medidores.values()].map((m) => ({
      ...m,
      corridas: [...m.corridas.entries()]
        .map(([horaInicio, duracion]) => ({ horaInicio, duracion }))
        .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio)),
    })),
  }))
}

/** Texto del cuadro al pasar el cursor: resultado de cada fase en cada corrida. */
function detalleCelda(medidor, variable, celda) {
  const lineas = [...celda.registros]
    .sort((a, b) => a.horaInicioRec.localeCompare(b.horaInicioRec) || a.fase - b.fase)
    .map((f) => `${f.horaInicioRec} a ${f.horaFinRec} · Fase ${f.fase}: ${resultadoDe(f.resultado).nombre}`)
  return [`${medidor.nombre} · ${variable.nombre}`, ...lineas].join('\n')
}

export default function BitacoraRecoleccion() {
  const [fechas, setFechas] = useState(null)
  const [fecha, setFecha] = useState('')
  const [filas, setFilas] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(null)
  // Ventana «Ver logs» (log crudo del recolector del día elegido).
  const [verLogs, setVerLogs] = useState(false)

  // Días con recolección; se elige el más reciente.
  useEffect(() => {
    const controlador = new AbortController()
    obtenerFechasRecoleccion({ signal: controlador.signal })
      .then((lista) => {
        setFechas(lista)
        if (lista.length > 0) setFecha(lista[0])
        else setCargando(false)
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setError(err.message)
          setCargando(false)
        }
      })
    return () => controlador.abort()
  }, [])

  // Filas del día elegido (se cancela si cambia la fecha o se sale de la vista).
  useEffect(() => {
    if (!fecha) return undefined
    const controlador = new AbortController()
    obtenerResumenRecoleccion(fecha, { signal: controlador.signal })
      .then(setFilas)
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setError(err.message)
          setFilas(null)
        }
      })
      .finally(() => {
        if (!controlador.signal.aborted) setCargando(false)
      })
    return () => controlador.abort()
  }, [fecha])

  const cambiarFecha = (e) => {
    setCargando(true)
    setError(null)
    setFecha(e.target.value)
  }

  const controladores = useMemo(() => (filas ? agrupar(filas) : []), [filas])
  // Última corrida del día: el registro con la mayor hora de fin ("HH:mm:ss" se ordena como texto).
  // De él salen la hora de inicio, la de fin y la duración del aviso de arriba.
  const ultima = filas?.reduce((ult, f) => (!ult || f.horaFinRec > ult.horaFinRec ? f : ult), null)
  const completos = controladores.filter((c) => c.resultado === 'Completo').length
  const conFaltantes = controladores.length - completos
  const porcentaje = (n) =>
    controladores.length ? `${((n * 100) / controladores.length).toLocaleString('es-MX', { maximumFractionDigits: 1 })} %` : '0 %'

  return (
    <div className="flex flex-col gap-6">
      {/* Selección del día y resumen general. */}
      <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <TituloSeccion
            Icono={ClipboardCheck}
            titulo="Bitácora de Recolección"
            subtitulo="Estado de actualización de los perfiles 5 minutales de cada medidor."
          />
          <div className="flex items-end gap-3">
            <label className="flex w-56 flex-col gap-1.5 text-sm font-medium text-slate-700">
              Día
              <select value={fecha} onChange={cambiarFecha} disabled={!fechas?.length} className={claseControl()}>
                {fechas?.map((f) => (
                  <option key={f} value={f}>
                    {formatearFecha(f)}
                  </option>
                ))}
              </select>
            </label>
            <BotonPrimario Icono={FileText} onClick={() => setVerLogs(true)} className="py-2.5">
              Ver logs
            </BotonPrimario>
          </div>
        </div>

        {error && (
          <div className="mt-5 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>
        )}
        {fechas?.length === 0 && (
          <p className="mt-5 text-sm text-slate-500">Todavía no hay recolecciones registradas.</p>
        )}

        {ultima && controladores.length > 0 && (
          <div className={`mt-5 flex flex-col gap-3 transition-opacity ${cargando ? 'opacity-50' : ''}`}>
            <p className="text-slate-800">
              El servicio de recolección de datos inició a las{' '}
              <span className="font-semibold tabular-nums">{ultima.horaInicioRec}</span> y finalizó el{' '}
              <span className="font-semibold">{formatearFecha(fecha)}</span> a las{' '}
              <span className="font-semibold tabular-nums">{ultima.horaFinRec}</span>
              {ultima.duracionRec && (
                <>
                  {' '}
                  (duración <span className="font-semibold tabular-nums">{ultima.duracionRec}</span>)
                </>
              )}
              .
            </p>
            <p className="text-sm text-slate-600">
              A continuación se muestra un listado de medidores con su estado de actualización de perfiles históricos:
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <TarjetaConteo
                texto="Controladores con todos sus medidores actualizados"
                valor={completos}
                total={controladores.length}
                porcentaje={porcentaje(completos)}
                colores={{ texto: 'text-verde-700', barra: 'bg-verde-500', fondo: 'bg-verde-100' }}
              />
              <TarjetaConteo
                texto="Controladores con uno o más medidores sin actualizar"
                valor={conFaltantes}
                total={controladores.length}
                porcentaje={porcentaje(conFaltantes)}
                colores={{ texto: 'text-red-600', barra: 'bg-red-600', fondo: 'bg-red-100' }}
              />
            </div>
            <Leyenda />
          </div>
        )}
        {cargando && !filas && fechas?.length !== 0 && !error && (
          <p className="mt-5 text-sm text-slate-500">Cargando bitácora…</p>
        )}
      </div>

      {/* Una tabla por controlador. */}
      <div className={`flex flex-col gap-6 transition-opacity ${cargando ? 'opacity-50' : ''}`}>
        {controladores.map((ctrl) => (
          <TablaControlador key={ctrl.id} ctrl={ctrl} />
        ))}
      </div>

      {verLogs && <VentanaLogRecolector fechaInicial={fecha} onCerrar={() => setVerLogs(false)} />}
    </div>
  )
}

// Tarjeta con un conteo de controladores: número, porcentaje y una barra que
// se llena según el porcentaje.
function TarjetaConteo({ texto, valor, total, porcentaje, colores }) {
  const ancho = total ? (valor * 100) / total : 0
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-sm font-medium text-slate-700">{texto}</p>
      <div className={`mt-2 flex items-baseline justify-between tabular-nums ${colores.texto}`}>
        <p>
          <span className="text-3xl font-bold">{valor}</span>
          <span className="text-lg font-medium text-slate-500"> / {total}</span>
        </p>
        <p className="text-2xl font-bold">{porcentaje}</p>
      </div>
      <div
        className={`mt-3 h-2.5 w-full overflow-hidden rounded-full ${colores.fondo}`}
        role="progressbar"
        aria-valuenow={Math.round(ancho)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={texto}
      >
        <div className={`h-full rounded-full transition-[width] duration-500 ${colores.barra}`} style={{ width: `${ancho}%` }} />
      </div>
    </div>
  )
}

// Significado de los colores de los cuadros.
function Leyenda() {
  return (
    <div className="flex flex-wrap items-center gap-5 text-sm text-slate-700">
      {Object.values(RESULTADOS).map((r) => (
        <span key={r.nombre} className="inline-flex items-center gap-2">
          <span className={`h-4 w-4 rounded-sm ${r.cuadro}`} aria-hidden="true" />
          {r.nombre}
        </span>
      ))}
      <span className="text-slate-500">· Pase el cursor sobre un cuadro para ver el detalle por fase.</span>
    </div>
  )
}

// Tabla de un controlador: encabezado del color de su peor resultado,
// filas = medidores (con hora de inicio y duración), columnas = variables.
function TablaControlador({ ctrl }) {
  const resultado = resultadoDe(ctrl.resultado)
  return (
    <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <header className={`px-5 py-3 font-semibold ${resultado.texto} ${resultado.barra}`}>Controlador: {ctrl.nombre}</header>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="border-b-2 border-verde-500 bg-verde-50">
            <tr>
              {['Medidores', 'Hora de inicio', 'Duración'].map((col) => (
                <th
                  key={col}
                  scope="col"
                  className="whitespace-nowrap px-4 py-3 text-left align-bottom text-base font-semibold text-verde-900"
                >
                  {col}
                </th>
              ))}
              {ctrl.variables.map((v) => (
                <th key={v.id} scope="col" className="w-24 px-2 py-3 text-center align-bottom text-xs font-semibold text-verde-900">
                  {v.nombre}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {ctrl.medidores.map((m) => (
              <tr key={m.id} className="hover:bg-slate-50">
                <td className="whitespace-nowrap px-4 py-2.5 text-base font-medium text-slate-800">{m.nombre}</td>
                {/* Una línea por corrida del día. */}
                <td className="whitespace-nowrap px-4 py-2.5 font-mono text-base tabular-nums text-slate-700">
                  {m.corridas.map((c) => (
                    <div key={c.horaInicio}>{c.horaInicio}</div>
                  ))}
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 font-mono text-base tabular-nums text-slate-700">
                  {m.corridas.map((c) => (
                    <div key={c.horaInicio}>{c.duracion ?? '—'}</div>
                  ))}
                </td>
                {ctrl.variables.map((v) => {
                  const celda = m.celdas.get(v.id)
                  return (
                    <td key={v.id} className="px-2 py-2.5 text-center">
                      {celda ? (
                        <span
                          title={detalleCelda(m, v, celda)}
                          aria-label={`${v.nombre}: ${resultadoDe(celda.resultado).nombre}`}
                          className={`inline-block h-5 w-6 cursor-help rounded-sm ${resultadoDe(celda.resultado).cuadro}`}
                        />
                      ) : (
                        <span className="text-slate-300" title="No se recolectó esta variable">
                          —
                        </span>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
