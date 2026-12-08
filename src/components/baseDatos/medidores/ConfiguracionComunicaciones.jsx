/**
 * ConfiguracionComunicaciones.jsx
 * ---------------------------------------------------------------------------
 * Formulario de configuración de comunicación con los medidores.
 *
 * Rol en el sistema:
 * - Es parte de la pestaña "Coms" del medidor (MainForm -> TabComunicaciones),
 *   debajo de la tarjeta de conexión.
 * - La configuración es GLOBAL (la misma para todos los medidores): el backend
 *   la guarda en Jsons/ProtocoloConfig.json y Jsons/TransporteConfig.json
 *   (ver services/configuracionComsService.js). Al montarse lee ambos archivos.
 * - Solo la ven SuperAdministrador (rolId 1) y Administrador (rolId 2), que
 *   pueden pulsar "Editar", cambiar los campos y "Guardar" o "Cancelar", también
 *   desde "Datos en línea". TabComunicaciones no la muestra al rol Usuario,
 *   porque el backend le responde 403.
 * - Transporte: serial (dispositivo RF conectado por COM; parámetros serial)
 *   o Ethernet (backend 514cd8f: la API se conecta a la dirIP de cada medidor
 *   con el puerto y timeout de los parámetros Ethernet). Solo se muestran los
 *   parámetros del transporte elegido; los del otro se conservan tal cual.
 *   Con Ethernet no hay dispositivo RF: «Usar RF» se desmarca y se bloquea
 *   (la API rechaza Ethernet con UsarRF = true).
 * - Lo guardado se aplica en la siguiente operación con un medidor
 *   (conectar, sincronizar o lectura en línea), sin reiniciar la API.
 * - Si cambian el Empaquetado o el Protocolo, antes de guardar se pide
 *   confirmación (ConfirmDialog): un valor que no coincide con el del medidor
 *   hace que TODAS las lecturas salgan incorrectas (pasó el 3-dic-2026 con
 *   Empaquetado en BigEndian; el medidor usa LittleEndian).
 */
import { useEffect, useState } from 'react'
import { Pencil, Settings2 } from 'lucide-react'
import {
  guardarProtocolo,
  guardarTransporte,
  leerProtocolo,
  leerTransporte,
} from '../../../services/configuracionComsService'
import TituloSeccion from '../../common/TituloSeccion'
import ConfirmDialog from '../../common/ConfirmDialog'
import { claseControl } from '../../common/clasesFormulario'

// Catálogos de opciones de los <select>: { valor, etiqueta }. Los valores son
// los que espera el backend (ver modelos ProtocoloConfig y SerialParams).
const OPCIONES = {
  transporte: [
    { valor: 1, etiqueta: 'Serial' },
    { valor: 2, etiqueta: 'Ethernet' },
  ],
  protocolo: [
    { valor: 1, etiqueta: 'ComsCEC' },
    { valor: 2, etiqueta: 'Modbus RTU' },
  ],
  com: Array.from({ length: 20 }, (_, i) => ({ valor: `COM${i + 1}`, etiqueta: `COM${i + 1}` })),
  baudRate: [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200].map((v) => ({ valor: v, etiqueta: String(v) })),
  paridad: [
    { valor: 0, etiqueta: 'Ninguna' },
    { valor: 1, etiqueta: 'Impar' },
    { valor: 2, etiqueta: 'Par' },
    { valor: 3, etiqueta: 'Marca' },
    { valor: 4, etiqueta: 'Espacio' },
  ],
  bitsDatos: [5, 6, 7, 8].map((v) => ({ valor: v, etiqueta: String(v) })),
  bitsParo: [
    { valor: 1, etiqueta: '1' },
    { valor: 2, etiqueta: '2' },
    { valor: 3, etiqueta: '1.5' },
  ],
  empaquetado: [
    { valor: 0, etiqueta: 'BigEndian' },
    { valor: 1, etiqueta: 'LittleEndian' },
    { valor: 2, etiqueta: 'BytesSwap' },
    { valor: 3, etiqueta: 'WordSwap' },
    { valor: 4, etiqueta: 'ByteAndWordSwap' },
  ],
}

// Valor de tipoTransporte para Ethernet (1 = serial).
const TRANSPORTE_ETHERNET = 2

// Agrega al catálogo el valor actual si no está (p. ej. COM25 o 4800 baudios
// escritos a mano en el archivo), para no perderlo ni mostrar otro.
function conValorActual(opciones, actual) {
  if (actual === undefined || actual === null || opciones.some((op) => op.valor === actual)) return opciones
  return [...opciones, { valor: actual, etiqueta: String(actual) }]
}

// Estilo de solo lectura que se suma al de los controles comunes.
const CLASES_DESHABILITADO = 'disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500'
const CLASES_CONTROL = claseControl(false, CLASES_DESHABILITADO)

// ---------------------------------------------------------------------------
// Sub-componentes de formulario (controlados)
// ---------------------------------------------------------------------------

// Envoltorio genérico: etiqueta + control (+ ayuda opcional).
function Campo({ etiqueta, ayuda, children }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-slate-900">{etiqueta}</span>
      {children}
      {ayuda && <span className="text-xs text-slate-500">{ayuda}</span>}
    </label>
  )
}

// <select> controlado. Los valores numéricos se devuelven como número.
function CampoSelect({ etiqueta, ayuda, value, onChange, opciones }) {
  const lista = conValorActual(opciones, value)
  const esNumerico = typeof lista[0]?.valor === 'number'
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda}>
      <select
        value={value ?? ''}
        onChange={(e) => onChange(esNumerico ? Number(e.target.value) : e.target.value)}
        className={CLASES_CONTROL}
      >
        {lista.map((op) => (
          <option key={op.valor} value={op.valor} disabled={op.deshabilitada}>
            {op.etiqueta}
          </option>
        ))}
      </select>
    </Campo>
  )
}

// Campo de texto (p. ej. una IP).
function CampoTexto({ etiqueta, ayuda, value, onChange, placeholder }) {
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda}>
      <input
        type="text"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        className={`${CLASES_CONTROL} font-mono`}
      />
    </Campo>
  )
}

// Campo numérico (milisegundos o puerto).
function CampoNumero({ etiqueta, ayuda, value, onChange, min, max }) {
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda}>
      <input
        type="number"
        min={min}
        max={max}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
        className={CLASES_CONTROL}
      />
    </Campo>
  )
}

// Checkbox controlado con etiqueta a la derecha.
// `deshabilitado` lo bloquea aunque el formulario esté en edición; `ayuda` explica por qué.
function CampoCheckbox({ etiqueta, checked, onChange, deshabilitado = false, ayuda }) {
  return (
    <label className="flex flex-wrap items-center gap-2 pt-6">
      <input
        type="checkbox"
        checked={Boolean(checked)}
        disabled={deshabilitado}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded border-slate-300 text-azul-700 focus:ring-2 focus:ring-azul-600 disabled:cursor-not-allowed"
      />
      <span className="text-sm font-semibold text-slate-900">{etiqueta}</span>
      {ayuda && <span className="w-full text-xs text-slate-500">{ayuda}</span>}
    </label>
  )
}

// Caja con título para agrupar campos relacionados.
function Seccion({ titulo, children }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
      <h3 className="mb-4 text-xs font-semibold uppercase tracking-wide text-slate-800">
        {titulo}
      </h3>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>
    </div>
  )
}

// Campos del protocolo que se confirman antes de guardar (afectan las
// lecturas de todos los medidores): campo -> { nombre, catálogo }.
const CAMPOS_CRITICOS = {
  dataPacker: { nombre: 'Empaquetado', opciones: OPCIONES.empaquetado },
  id: { nombre: 'Protocolo', opciones: OPCIONES.protocolo },
}

// Etiqueta legible de un valor según su catálogo (o el valor tal cual).
const etiquetaDe = (opciones, valor) => opciones.find((op) => op.valor === valor)?.etiqueta ?? String(valor)

// Estilos de la caja de aviso según su tipo.
const CLASES_AVISO = {
  error: 'border-red-200 bg-red-50 text-red-700',
  exito: 'border-verde-200 bg-verde-50 text-verde-700',
  info: 'border-amber-200 bg-amber-50 text-amber-800',
}

// ---------------------------------------------------------------------------
// Vista principal
// ---------------------------------------------------------------------------

// Props:
// - puedeEditar: true para SuperAdministrador y Administrador (TabComunicaciones
//   solo monta este formulario para ellos).
export default function ConfiguracionComunicaciones({ puedeEditar = false }) {
  // Valores actuales del formulario: { protocolo, transporte } tal como los da el backend.
  const [config, setConfig] = useState(null)
  // Última configuración leída o guardada, para "Cancelar" y para saber qué cambió.
  const [configGuardada, setConfigGuardada] = useState(null)
  // Estados de la interfaz.
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [editando, setEditando] = useState(false)
  const [aviso, setAviso] = useState(null) // { tipo: 'error' | 'exito' | 'info', texto }
  // Cambios críticos en espera de confirmación: [{ nombre, antes, despues }] o null.
  const [cambiosCriticos, setCambiosCriticos] = useState(null)

  // Lectura inicial de los dos archivos. AbortController cancela las
  // peticiones si el usuario sale de la vista antes de que respondan.
  useEffect(() => {
    const controlador = new AbortController()
    const { signal } = controlador

    Promise.all([leerProtocolo({ signal }), leerTransporte({ signal })])
      .then(([protocolo, transporte]) => {
        const leida = { protocolo, transporte }
        setConfig(leida)
        setConfigGuardada(leida)
      })
      .catch((err) => {
        if (err.name === 'AbortError') return
        setAviso({ tipo: 'error', texto: `No se pudo leer la configuración de comunicaciones: ${err.message}` })
      })
      .finally(() => {
        if (!signal.aborted) setCargando(false)
      })

    return () => controlador.abort()
  }, [])

  // Setters de cada parte de la configuración.
  const cambiarProtocolo = (campo) => (valor) =>
    setConfig((prev) => ({ ...prev, protocolo: { ...prev.protocolo, [campo]: valor } }))
  // Al elegir Ethernet se desmarca «Usar RF» (no hay dispositivo RF).
  const cambiarTransporte = (valor) =>
    setConfig((prev) => ({
      ...prev,
      protocolo: {
        ...prev.protocolo,
        tipoTransporte: valor,
        usarRF: valor === TRANSPORTE_ETHERNET ? false : prev.protocolo.usarRF,
      },
    }))
  const cambiarEthernet = (campo) => (valor) =>
    setConfig((prev) => ({
      ...prev,
      transporte: { ...prev.transporte, ethernetParams: { ...prev.transporte.ethernetParams, [campo]: valor } },
    }))
  const cambiarSerial = (campo) => (valor) =>
    setConfig((prev) => ({
      ...prev,
      transporte: { ...prev.transporte, serialParams: { ...prev.transporte.serialParams, [campo]: valor } },
    }))

  // Descarta los cambios y sale del modo edición.
  const cancelarEdicion = () => {
    setConfig(configGuardada)
    setEditando(false)
    setAviso(null)
  }

  // «Guardar»: si cambió el Empaquetado o el Protocolo pide confirmación;
  // si no, guarda directo.
  const guardar = (e) => {
    e.preventDefault()
    if (!puedeEditar || !config) return

    const cambioProtocolo = JSON.stringify(config.protocolo) !== JSON.stringify(configGuardada.protocolo)
    const cambioTransporte = JSON.stringify(config.transporte) !== JSON.stringify(configGuardada.transporte)
    if (!cambioProtocolo && !cambioTransporte) {
      setEditando(false)
      setAviso({ tipo: 'info', texto: 'No hubo cambios que guardar.' })
      return
    }

    const criticos = Object.entries(CAMPOS_CRITICOS)
      .filter(([campo]) => config.protocolo[campo] !== configGuardada.protocolo[campo])
      .map(([campo, { nombre, opciones }]) => ({
        nombre,
        antes: etiquetaDe(opciones, configGuardada.protocolo[campo]),
        despues: etiquetaDe(opciones, config.protocolo[campo]),
      }))
    if (criticos.length > 0) {
      setCambiosCriticos(criticos)
      return
    }
    ejecutarGuardado(cambioProtocolo, cambioTransporte)
  }

  // Confirmación aceptada: se guarda (el protocolo cambió seguro; el transporte, si cambió).
  const confirmarCambiosCriticos = () => {
    setCambiosCriticos(null)
    const cambioTransporte = JSON.stringify(config.transporte) !== JSON.stringify(configGuardada.transporte)
    ejecutarGuardado(true, cambioTransporte)
  }

  // Guarda solo los archivos que cambiaron (cada PUT reemplaza el archivo completo).
  const ejecutarGuardado = async (cambioProtocolo, cambioTransporte) => {
    setGuardando(true)
    setAviso(null)
    // Se actualiza lo ya guardado paso a paso: si el segundo PUT falla, el
    // primero sí quedó en el servidor y "Cancelar" no debe regresarlo.
    let guardada = configGuardada
    try {
      if (cambioProtocolo) {
        const protocolo = await guardarProtocolo(config.protocolo)
        guardada = { ...guardada, protocolo: protocolo ?? config.protocolo }
        setConfigGuardada(guardada)
      }
      if (cambioTransporte) {
        const transporte = await guardarTransporte(config.transporte)
        guardada = { ...guardada, transporte: transporte ?? config.transporte }
        setConfigGuardada(guardada)
      }
      setConfig(guardada)
      setEditando(false)
      setAviso({
        tipo: 'exito',
        texto: 'Configuración guardada. Se aplicará en la siguiente operación con un medidor.',
      })
    } catch (err) {
      setAviso({ tipo: 'error', texto: `No se pudo guardar: ${err.message}` })
    } finally {
      setGuardando(false)
    }
  }

  const protocolo = config?.protocolo
  const serial = config?.transporte?.serialParams
  const ethernet = config?.transporte?.ethernetParams
  const esEthernet = protocolo?.tipoTransporte === TRANSPORTE_ETHERNET
  // El formulario solo es editable en modo edición y sin peticiones en curso.
  const soloLectura = !puedeEditar || !editando || guardando || cargando || !config

  return (
    <form onSubmit={guardar} className="w-full rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      {/* Barra superior: título + botón Editar. */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-4">
        <TituloSeccion
          Icono={Settings2}
          titulo="Configuración de comunicaciones"
          subtitulo="Aplica a todos los medidores"
        />

        {puedeEditar && !editando && (
          <button
            type="button"
            disabled={cargando || !config}
            onClick={() => {
              setEditando(true)
              setAviso(null)
            }}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-azul-700 px-6 py-2 font-semibold text-white transition-colors hover:bg-azul-800 hover:shadow-md active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            Editar
          </button>
        )}
      </div>

      {/* Mensajes de estado (carga, errores, confirmaciones). */}
      {cargando && <p className="mb-4 text-sm text-slate-500">Leyendo la configuración del servidor…</p>}
      {aviso && (
        <div role="status" className={`mb-4 rounded-md border p-3 text-sm ${CLASES_AVISO[aviso.tipo]}`}>
          {aviso.texto}
        </div>
      )}

      {/* Sin configuración leída no hay nada que mostrar (el aviso explica por qué). */}
      {config && (
        // <fieldset disabled> deshabilita de una sola vez todos los controles internos.
        <fieldset disabled={soloLectura} className="flex flex-col gap-6">
          {/* Parámetros generales */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <CampoSelect
              etiqueta="Transporte"
              value={protocolo.tipoTransporte}
              onChange={cambiarTransporte}
              opciones={OPCIONES.transporte}
            />
            <CampoCheckbox
              etiqueta="Usar RF"
              checked={protocolo.usarRF}
              onChange={cambiarProtocolo('usarRF')}
              deshabilitado={esEthernet}
              ayuda={esEthernet ? 'No aplica con Ethernet.' : undefined}
            />
            <CampoSelect
              etiqueta="Protocolo"
              value={protocolo.id}
              onChange={cambiarProtocolo('id')}
              opciones={OPCIONES.protocolo}
            />
          </div>

          {/* Parámetros del transporte elegido: serial o Ethernet. */}
          {!esEthernet && serial && (
            <Seccion titulo="Parámetros serial">
              <CampoSelect etiqueta="Com" value={serial.com} onChange={cambiarSerial('com')} opciones={OPCIONES.com} />
              <CampoSelect
                etiqueta="Baud Rate"
                value={serial.baudRate}
                onChange={cambiarSerial('baudRate')}
                opciones={OPCIONES.baudRate}
              />
              <CampoSelect
                etiqueta="Paridad"
                value={serial.paridad}
                onChange={cambiarSerial('paridad')}
                opciones={OPCIONES.paridad}
              />
              <CampoSelect
                etiqueta="Bits de Datos"
                value={serial.bitsDatos}
                onChange={cambiarSerial('bitsDatos')}
                opciones={OPCIONES.bitsDatos}
              />
              <CampoSelect
                etiqueta="Bits de Paro"
                value={serial.bitsParo}
                onChange={cambiarSerial('bitsParo')}
                opciones={OPCIONES.bitsParo}
              />
              <CampoNumero
                etiqueta="TimeOut del puerto (ms)"
                ayuda="Lectura y escritura del puerto COM (1 a 120000)."
                min={1}
                max={120000}
                value={serial.timeout}
                onChange={cambiarSerial('timeout')}
              />
            </Seccion>
          )}

          {esEthernet && ethernet && (
            <Seccion titulo="Parámetros Ethernet">
              <CampoTexto
                etiqueta="IP inicial"
                ayuda="Al conectar, el servidor usa la dirección IP registrada de cada medidor."
                placeholder="000.000.000.000"
                value={ethernet.ip}
                onChange={cambiarEthernet('ip')}
              />
              <CampoNumero
                etiqueta="Puerto TCP"
                ayuda="El mismo para todos los medidores (1 a 65535)."
                min={1}
                max={65535}
                value={ethernet.port}
                onChange={cambiarEthernet('port')}
              />
              <CampoNumero
                etiqueta="TimeOut de conexión (ms)"
                ayuda="Espera de la conexión Ethernet (1 a 120000)."
                min={1}
                max={120000}
                value={ethernet.timeout}
                onChange={cambiarEthernet('timeout')}
              />
            </Seccion>
          )}

          {/* Parámetros del protocolo */}
          <Seccion titulo="Parámetros">
            <CampoNumero
              etiqueta="TimeOut de respuesta (ms)"
              ayuda="Espera de la respuesta del medidor en cada intento (101 a 120000)."
              min={101}
              max={120000}
              value={protocolo.timeoutRx}
              onChange={cambiarProtocolo('timeoutRx')}
            />
            <CampoSelect
              etiqueta="Empaquetado"
              value={protocolo.dataPacker}
              onChange={cambiarProtocolo('dataPacker')}
              opciones={OPCIONES.empaquetado}
            />
            <CampoCheckbox
              etiqueta="Ver mensajes RxTx (en la bitácora)"
              checked={protocolo.pubTramasRxTx}
              onChange={cambiarProtocolo('pubTramasRxTx')}
            />
          </Seccion>
        </fieldset>
      )}

      {/* Acciones de guardado: solo en modo edición. */}
      {puedeEditar && editando && (
        <div className="mt-6 flex justify-center gap-3 border-t border-slate-200 pt-6">
          <button
            type="button"
            onClick={cancelarEdicion}
            disabled={guardando}
            className="cursor-pointer rounded-lg border border-slate-300 px-6 py-2 font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="cursor-pointer rounded-lg bg-azul-700 px-6 py-2 font-semibold text-white transition-colors hover:bg-azul-800 hover:shadow-md active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      )}

      {/* Confirmación de cambios que afectan las lecturas de todos los medidores. */}
      <ConfirmDialog
        abierto={cambiosCriticos !== null}
        titulo={
          cambiosCriticos?.length === 1
            ? `¿Cambiar el ${cambiosCriticos[0].nombre.toLowerCase()}?`
            : '¿Cambiar el empaquetado y el protocolo?'
        }
        mensaje={
          <>
            <ul className="mb-3 space-y-1">
              {cambiosCriticos?.map((c) => (
                <li key={c.nombre}>
                  <span className="font-semibold text-slate-800">{c.nombre}:</span> {c.antes} → {c.despues}
                </li>
              ))}
            </ul>
            <p>
              Este cambio afecta las lecturas de <span className="font-semibold">todos los medidores</span>. Si no
              coincide con el del medidor, todos los valores se leerán incorrectos.
            </p>
          </>
        }
        textoConfirmar="Sí, guardar"
        onConfirmar={confirmarCambiosCriticos}
        onCancelar={() => setCambiosCriticos(null)}
      />
    </form>
  )
}
