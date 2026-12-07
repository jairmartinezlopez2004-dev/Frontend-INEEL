/**
 * ConfiguracionRecolector.jsx
 * ---------------------------------------------------------------------------
 * Pantalla «Configuración del recolector» (menú de Configuración).
 *
 * Rol en el sistema:
 * - Muestra y permite cambiar la carpeta donde el programa recolector escribe
 *   sus logs (un archivo Log_AAAA-MM-DD.txt por día). Es la carpeta que lee el
 *   botón «Ver logs» de la Bitácora de Recolección.
 * - El backend la guarda en Jsons/RecolectorConfig.json
 *   (GET/PUT /api/LogsRecolector/configuracion, ver
 *   services/logsRecolectorService.js). El cambio aplica desde la siguiente
 *   consulta de logs, sin reiniciar la API.
 * - Solo SuperAdministrador y Administrador (App.jsx solo monta la ruta para
 *   ellos; el backend responde 403 a los demás).
 * - Si el archivo falta o no es válido, el GET responde 500: se muestra el
 *   aviso y se deja editar para corregirlo con «Guardar».
 */
import { useEffect, useState } from 'react'
import { FolderCog, Pencil } from 'lucide-react'
import TituloSeccion from '../../common/TituloSeccion'
import { claseControl } from '../../common/clasesFormulario'
import {
  guardarConfiguracionRecolector,
  leerConfiguracionRecolector,
} from '../../../services/logsRecolectorService'

// Estilos de la caja de aviso según su tipo (los mismos de la configuración de comunicaciones).
const CLASES_AVISO = {
  error: 'border-red-200 bg-red-50 text-red-700',
  exito: 'border-verde-200 bg-verde-50 text-verde-700',
  info: 'border-amber-200 bg-amber-50 text-amber-800',
}

// Estilo de solo lectura que se suma al de los controles comunes.
const CLASES_DESHABILITADO = 'disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500'

// Ruta absoluta de Windows (C:\…) o de red (\\servidor\…); el backend hace la validación definitiva.
const esRutaAbsoluta = (ruta) => /^[a-zA-Z]:[\\/]/.test(ruta) || /^\\\\[^\\]+\\/.test(ruta)

export default function ConfiguracionRecolector() {
  // Carpeta que se edita en el campo y la última leída o guardada (para «Cancelar»).
  const [carpeta, setCarpeta] = useState('')
  const [carpetaGuardada, setCarpetaGuardada] = useState('')
  // Estados de la interfaz.
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [editando, setEditando] = useState(false)
  const [errorCampo, setErrorCampo] = useState('')
  const [aviso, setAviso] = useState(null) // { tipo: 'error' | 'exito' | 'info', texto }

  // Lectura inicial; AbortController la cancela si el usuario sale antes de la respuesta.
  useEffect(() => {
    const controlador = new AbortController()
    const { signal } = controlador

    leerConfiguracionRecolector({ signal })
      .then((config) => {
        const leida = config?.carpetaLogs ?? ''
        setCarpeta(leida)
        setCarpetaGuardada(leida)
      })
      .catch((err) => {
        if (err.name === 'AbortError') return
        setAviso({
          tipo: 'error',
          texto: `No se pudo leer la configuración del recolector: ${err.message} Puede corregirla con «Editar».`,
        })
      })
      .finally(() => {
        if (!signal.aborted) setCargando(false)
      })

    return () => controlador.abort()
  }, [])

  // Descarta los cambios y sale del modo edición.
  const cancelarEdicion = () => {
    setCarpeta(carpetaGuardada)
    setEditando(false)
    setErrorCampo('')
    setAviso(null)
  }

  const guardar = async (e) => {
    e.preventDefault()
    const nueva = carpeta.trim()

    if (!nueva) {
      setErrorCampo('La carpeta es obligatoria.')
      return
    }
    if (!esRutaAbsoluta(nueva)) {
      setErrorCampo('Escriba una ruta completa, por ejemplo C:\\Users\\usuario\\AppData\\Local\\MedicionPQ\\Logs.')
      return
    }
    if (nueva === carpetaGuardada) {
      setEditando(false)
      setErrorCampo('')
      setCarpeta(nueva)
      setAviso({ tipo: 'info', texto: 'No hubo cambios que guardar.' })
      return
    }

    setGuardando(true)
    setErrorCampo('')
    setAviso(null)
    try {
      const guardada = await guardarConfiguracionRecolector({ carpetaLogs: nueva })
      const valor = guardada?.carpetaLogs ?? nueva
      setCarpeta(valor)
      setCarpetaGuardada(valor)
      setEditando(false)
      setAviso({
        tipo: 'exito',
        texto: 'Carpeta guardada. «Ver logs» de la Bitácora de Recolección la usará desde la siguiente consulta.',
      })
    } catch (err) {
      setAviso({ tipo: 'error', texto: `No se pudo guardar: ${err.message}` })
    } finally {
      setGuardando(false)
    }
  }

  const soloLectura = !editando || guardando || cargando

  return (
    <form onSubmit={guardar} noValidate className="w-full rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      {/* Barra superior: título + botón Editar. */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-4">
        <TituloSeccion
          Icono={FolderCog}
          titulo="Configuración del recolector"
          subtitulo="Carpeta de logs que muestra «Ver logs» en la Bitácora de Recolección"
        />

        {!editando && (
          <button
            type="button"
            disabled={cargando}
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

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-slate-900">Carpeta de logs del recolector</span>
        <input
          type="text"
          value={carpeta}
          onChange={(e) => {
            setCarpeta(e.target.value)
            if (errorCampo) setErrorCampo('')
          }}
          disabled={soloLectura}
          spellCheck={false}
          placeholder="C:\Users\usuario\AppData\Local\MedicionPQ\Logs"
          aria-invalid={Boolean(errorCampo)}
          className={`${claseControl(Boolean(errorCampo), CLASES_DESHABILITADO)} w-full font-mono`}
        />
        {errorCampo ? (
          <span className="text-xs text-red-600">{errorCampo}</span>
        ) : (
          <span className="text-xs text-slate-500">
            Ruta completa en el servidor donde el recolector escribe un archivo por día (Log_AAAA-MM-DD.txt). La
            carpeta no tiene que existir todavía.
          </span>
        )}
      </label>

      {/* Acciones de guardado: solo en modo edición. */}
      {editando && (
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
    </form>
  )
}
