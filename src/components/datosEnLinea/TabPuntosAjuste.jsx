/**
 * TabPuntosAjuste.jsx
 * ---------------------------------------------------------------------------
 * Vista "Puntos de ajuste" del medidor (ajustes internos): un menú lateral
 * con las secciones Multiplicadores, Límites de alarmas, Identificadores,
 * Ethernet, Fecha-Hora y Firmware. (La opción Reset de fábrica se retiró a petición
 * del usuario, para que no se pueda borrar la configuración del medidor
 * desde el visor.)
 *
 * Rol en el sistema:
 * - Cada sección tiene su botón "Solicitar", que pide al backend la lectura
 *   en línea de esa sección (POST /ConexionMedidor/<seccion>, mediante
 *   useLecturaMedidor) y muestra los puntos tal como llegan: descripción,
 *   tag, tipo de dato y valor.
 * - Por ahora el backend solo LEE los puntos de ajuste; no hay ruta para
 *   enviarlos al medidor, así que la vista no ofrece modificar ni descargar.
 * - Cualquier usuario con sesión puede solicitarlos (así lo permite la API).
 * - Ethernet (direcciones MAC, IP, máscara, gateway y DNS) es por ahora SOLO
 *   LA VISTA: el backend todavía no tiene la ruta para leerla, así que el botón
 *   «Solicitar» está deshabilitado y los valores se muestran vacíos. Cuando el
 *   compañero publique la ruta, se conecta como las demás secciones.
 */
import { useState } from 'react'
import { Download, Network, SlidersHorizontal } from 'lucide-react'
import TituloSeccion from '../common/TituloSeccion'
import EncabezadoLectura from './EncabezadoLectura'
import { formatearValor, useLecturaMedidor } from '../../hooks/useLecturaMedidor'
import { formatoDirRed } from '../../utils/direccionRed'

// Secciones del menú. `id` es la ruta del backend (SECCIONES_PUNTOS_AJUSTE).
const SECCIONES = [
  { id: 'multiplicadores', texto: 'Multiplicadores', titulo: "Multiplicadores (TP's y TC's)" },
  { id: 'limitesalarmas', texto: 'Límites alarmas', titulo: 'Límites de alarmas' },
  { id: 'identificadores', texto: 'Identificadores', titulo: 'Identificadores' },
  // Solo vista: aún sin ruta en el backend (ver SeccionEthernet).
  { id: 'ethernet', texto: 'Ethernet', titulo: 'Direcciones Ethernet', soloVista: true },
  { id: 'fechahora', texto: 'Fecha-Hora', titulo: 'Fecha y hora' },
  { id: 'firmware', texto: 'Firmware', titulo: 'Firmware' },
]

/**
 * Texto con el que se muestra el valor de un punto según su tipo de dato.
 * El backend lo manda sin conversión: números para FLOAT32 e Int16, texto
 * para STRING y BCD. La dirección de red se muestra en hexadecimal, como en
 * el resto del sistema.
 */
function textoValor(punto) {
  const { valor, tag, tipoDato } = punto
  if (valor === null || valor === undefined || valor === '') return '—'
  if (String(tag).trim().toUpperCase() === 'DIR_RED' && Number.isFinite(Number(valor))) {
    return formatoDirRed(Number(valor))
  }
  if (tipoDato === 'STRING' || tipoDato === 'BCD') return String(valor).trim()
  return formatearValor(valor)
}

// Props:
// - seccion: elemento de SECCIONES.
// - medidor: medidor seleccionado.
function SeccionPuntos({ seccion, medidor }) {
  const lectura = useLecturaMedidor({ medidor, grupo: seccion.id, tagsCatalogo: [] })
  const { puntos, ultimaLectura } = lectura

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4">
      <EncabezadoLectura Icono={SlidersHorizontal} titulo={seccion.titulo} lectura={lectura} medidor={medidor} />

      {/* Tabla de los puntos leídos (solo después de una lectura exitosa). */}
      {ultimaLectura && (
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          {puntos.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">El medidor no devolvió puntos para esta sección.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b-2 border-verde-500 bg-verde-50 text-left text-xs font-semibold uppercase text-verde-900">
                <tr>
                  <th className="px-6 py-3">Descripción</th>
                  <th className="px-6 py-3">Tag</th>
                  <th className="px-6 py-3">Tipo de dato</th>
                  <th className="px-6 py-3 text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {puntos.map((punto) => (
                  <tr key={`${punto.idGE}-${punto.tag}`} className="hover:bg-slate-50">
                    <td className="px-6 py-3 text-slate-800">{punto.descripcion}</td>
                    <td className="px-6 py-3 font-mono text-xs text-slate-600">{String(punto.tag).trim()}</td>
                    <td className="px-6 py-3 font-mono text-xs text-slate-600">{punto.tipoDato ?? '—'}</td>
                    <td className="px-6 py-3 text-right font-mono text-base font-semibold tabular-nums text-verde-600">
                      {textoValor(punto)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  )
}

// Campos de la sección Ethernet, en el orden de la pantalla original del
// medidor (columna izquierda y derecha).
const CAMPOS_ETHERNET = [
  { etiqueta: 'Dirección MAC', formato: '00:00:00:00:00:00' },
  { etiqueta: 'Gateway', formato: '000.000.000.000' },
  { etiqueta: 'Dirección IP', formato: '000.000.000.000' },
  { etiqueta: 'Servidor DNS', formato: '000.000.000.000' },
  { etiqueta: 'Máscara de subred', formato: '000.000.000.000' },
]

// Sección Ethernet: misma apariencia que las demás, pero sin lectura (el
// backend aún no tiene la ruta). Los valores se muestran vacíos («—»).
// Props:
// - seccion: elemento de SECCIONES.
function SeccionEthernet({ seccion }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4">
      <div className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <TituloSeccion Icono={Network} titulo={seccion.titulo} subtitulo="Sin lectura." />
          <button
            type="button"
            disabled
            title="Disponible cuando el servidor ofrezca esta lectura"
            className="inline-flex cursor-not-allowed items-center gap-2 rounded-lg bg-azul-700 px-6 py-2.5 font-semibold text-white opacity-50 shadow-sm"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Solicitar
          </button>
        </div>
        <div role="status" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Esta lectura todavía no está disponible en el servidor.
        </div>
      </div>

      <section className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <dl className="grid grid-cols-1 gap-x-10 gap-y-5 md:grid-cols-2">
          {CAMPOS_ETHERNET.map((campo) => (
            <div key={campo.etiqueta} className="flex flex-col gap-1.5">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">{campo.etiqueta}</dt>
              <dd
                title={`Formato: ${campo.formato}`}
                className="rounded-md border border-gray-200 bg-slate-50 px-4 py-2.5 font-mono text-base font-semibold tabular-nums text-verde-600"
              >
                —
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}

// Props:
// - medidor: medidor seleccionado.
function TabPuntosAjuste({ medidor }) {
  const [seccionId, setSeccionId] = useState('multiplicadores')
  const seccion = SECCIONES.find((s) => s.id === seccionId)

  return (
    <div className="flex-1 overflow-auto pt-4">
      <div className="flex flex-col gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <TituloSeccion
            Icono={SlidersHorizontal}
            titulo="Ajustes internos del medidor"
            subtitulo="Elija una sección y pulse «Solicitar» para leerla del medidor."
          />
        </div>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          {/* Menú de secciones (texto blanco sobre el fondo de la foto). */}
          <nav className="flex w-full flex-row gap-2 overflow-x-auto lg:w-56 lg:flex-col">
            {SECCIONES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSeccionId(s.id)}
                className={`cursor-pointer whitespace-nowrap rounded-md border-l-4 px-4 py-2.5 text-left text-sm font-medium transition-colors ${
                  seccionId === s.id
                    ? 'border-verde-400 bg-white text-azul-800'
                    : 'border-transparent text-white hover:bg-white/15'
                }`}
              >
                {s.texto}
              </button>
            ))}
          </nav>

          {/* `key` reinicia la lectura al cambiar de sección. */}
          {seccion.soloVista ? (
            <SeccionEthernet seccion={seccion} />
          ) : (
            <SeccionPuntos key={seccion.id} seccion={seccion} medidor={medidor} />
          )}
        </div>
      </div>
    </div>
  )
}

export default TabPuntosAjuste
