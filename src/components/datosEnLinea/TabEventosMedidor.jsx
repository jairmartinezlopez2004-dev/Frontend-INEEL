/**
 * TabEventosMedidor.jsx
 * ---------------------------------------------------------------------------
 * Vista de "Eventos" del medidor (datos en línea): pide al medidor los
 * eventos que tiene en su memoria y los muestra en una tabla con número de
 * evento, descripción, consumo, unidad, fecha y hora de registro.
 *
 * Rol en el sistema:
 * Replica la pestaña Eventos del visor de escritorio anterior:
 * - "Solicitar" lee los eventos del medidor. Es el único botón: a petición
 *   del usuario se quitaron "Cargar" y "Guardar" (archivo CSV) y la columna
 *   de casillas "Guardar" que usaban.
 * No confundir con "Eventos registrados" del menú principal, que es el
 * historial que el sistema guarda en la base de datos.
 *
 * Integración con el WebService:
 * - La lectura está pendiente en el backend: POST /ConexionMedidor/eventos
 *   existe pero responde 501 (faltan los puntos de eventos en PuntosIO).
 * - Mientras tanto la tabla queda vacía: a petición del usuario se quitaron
 *   los eventos de ejemplo que se inventaban con el catálogo, para mostrar
 *   solo lo que mande el backend. Al terminarse la ruta, `solicitar` la
 *   llamará y acomodará la respuesta en `eventos` con las claves de COLUMNAS.
 */
import { useMemo, useState } from 'react'
import { claseCeldaUnidad } from '../../services/unidadesService'
import { BellRing, Download } from 'lucide-react'
import TituloSeccion from '../common/TituloSeccion'
import { BotonPrimario } from '../common/Botones'

// Columnas ordenables: clave del renglón, encabezado y alineación.
const COLUMNAS = [
  { clave: 'numEvento', titulo: 'Núm. evento', derecha: true },
  { clave: 'descripcion', titulo: 'Descripción del evento' },
  { clave: 'consumo', titulo: 'Consumo', derecha: true },
  { clave: 'unidad', titulo: 'Unidad' },
  { clave: 'fecha', titulo: 'Fecha reg.' },
  { clave: 'hora', titulo: 'Hora reg.' },
]

/** Compara dos renglones por una columna (números como número, lo demás como texto). */
function comparar(a, b, clave) {
  const x = a[clave]
  const y = b[clave]
  if (typeof x === 'number' && typeof y === 'number') return x - y
  return String(x).localeCompare(String(y), 'es')
}

// Props: recibe `medidor` (medidor seleccionado); se usará al conectar la
// lectura real de eventos con el backend.
function TabEventosMedidor() {
  // Eventos leídos del medidor: [{ clave, numEvento, descripcion, consumo, unidad, fecha, hora }].
  // eslint-disable-next-line no-unused-vars -- setEventos se usará al conectar el backend.
  const [eventos, setEventos] = useState([])
  // Orden de la tabla; por omisión, del más reciente al más antiguo.
  const [orden, setOrden] = useState({ clave: 'fecha', descendente: true })
  const [mensaje, setMensaje] = useState(null)

  const ordenados = useMemo(() => {
    const lista = [...eventos].sort((a, b) => {
      const resultado = comparar(a, b, orden.clave)
      // Fecha y hora juntas: a igual fecha decide la hora.
      return resultado !== 0 || orden.clave !== 'fecha' ? resultado : comparar(a, b, 'hora')
    })
    return orden.descendente ? lista.reverse() : lista
  }, [eventos, orden])

  // Punto donde, al conectar el backend, se pedirán los eventos al medidor.
  // Hoy el servidor aún no los entrega: no se muestra ningún dato.
  const solicitar = () => {
    setMensaje({ tipo: 'aviso', texto: 'La lectura de eventos del medidor todavía no está disponible en el servidor.' })
  }

  const ordenarPor = (clave) =>
    setOrden((prev) => ({ clave, descendente: prev.clave === clave ? !prev.descendente : false }))

  return (
    <div className="flex-1 overflow-auto pt-4">
      <div className="flex flex-col gap-4">
        {/* Encabezado: título, cantidad de eventos y botón Solicitar (igual que las demás pestañas en línea). */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
          <TituloSeccion Icono={BellRing} titulo="Eventos registrados en el medidor" />
          <div className="flex items-center gap-4">
            <span className="text-sm font-medium text-gray-600">
              {eventos.length} {eventos.length === 1 ? 'evento' : 'eventos'}
            </span>
            <BotonPrimario
              Icono={Download}
              onClick={solicitar}
              className="px-6"
            >
              Solicitar
            </BotonPrimario>
          </div>
        </div>

        {mensaje && (
          <div role="status" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            {mensaje.texto}
          </div>
        )}

        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-verde-50 border-b-2 border-verde-500 text-xs font-semibold text-verde-900">
                <tr>
                  {COLUMNAS.map((c) => (
                    <th key={c.clave} className={`px-4 py-3 ${c.derecha ? 'text-right' : 'text-left'}`}>
                      <button
                        type="button"
                        onClick={() => ordenarPor(c.clave)}
                        className="inline-flex cursor-pointer items-center gap-1 hover:text-azul-700"
                      >
                        {c.titulo}
                        <span className="w-2 text-azul-700">
                          {orden.clave === c.clave ? (orden.descendente ? '▼' : '▲') : ''}
                        </span>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {ordenados.length === 0 ? (
                  <tr>
                    <td colSpan={COLUMNAS.length} className="px-4 py-12 text-center text-gray-400">
                      Presione "Solicitar" para leer los eventos del medidor.
                    </td>
                  </tr>
                ) : (
                  ordenados.map((e) => (
                    <tr key={e.clave} className="hover:bg-gray-50">
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-gray-900">{e.numEvento}</td>
                      <td className="px-4 py-2.5 text-gray-900">{e.descripcion}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-gray-900">
                        {Number.isFinite(e.consumo) ? e.consumo.toFixed(2) : '—'}
                      </td>
                      <td className={`px-4 py-2.5 text-gray-700 ${claseCeldaUnidad(e.unidad)}`}>{e.unidad}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-gray-700">{e.fecha}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-gray-700">{e.hora}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}

export default TabEventosMedidor
