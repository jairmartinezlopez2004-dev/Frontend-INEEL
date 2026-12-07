/**
 * logsRecolectorService.js
 * ---------------------------------------------------------------------------
 * Acceso al WebService para el botón «Ver logs» de la Bitácora de Recolección:
 * los archivos de log que escribe el programa recolector (uno por día,
 * Log_AAAA-MM-DD.txt en la carpeta indicada en Jsons/RecolectorConfig.json del
 * servidor). Se entregan en crudo y solo para lectura. También lee y cambia esa
 * carpeta (pantalla «Configuración del recolector»).
 *
 * Endpoints usados (solo SuperAdministrador y Administrador, backend 868bb43).
 *   GET /LogsRecolector/fechas
 *     -> 200 ["AAAA-MM-DD", …]  días con archivo de log, del más reciente al más
 *                               antiguo; [] si la carpeta no existe o está vacía
 *   GET /LogsRecolector?fecha=AAAA-MM-DD
 *     -> 200 texto plano: el archivo completo, tal cual
 *     -> 400 { mensaje }  falta la fecha o no tiene el formato AAAA-MM-DD
 *     -> 404 { mensaje }  no hay archivo de log para ese día
 *     -> 500 { mensaje }  RecolectorConfig.json falta o no es válido
 *   GET /LogsRecolector/configuracion
 *     -> 200 { carpetaLogs }  carpeta actual de los logs del recolector
 *     -> 500 { mensaje }      el archivo falta o no es válido (se corrige con PUT)
 *   PUT /LogsRecolector/configuracion  body { carpetaLogs }
 *     -> 200 { carpetaLogs }  guardada; aplica desde la siguiente consulta, sin reiniciar la API
 *     -> 400 { mensaje }      falta la carpeta o no es una ruta absoluta
 */
import { apiGet, apiPut } from './api'

// Ruta del WebService usada en este módulo (relativa a la URL base).
const RUTA = '/LogsRecolector'

/** Días que tienen archivo de log ("AAAA-MM-DD"), del más reciente al más antiguo. */
export const obtenerFechasLogRecolector = ({ signal } = {}) => apiGet(`${RUTA}/fechas`, { signal })

/** Contenido completo, sin procesar, del log del recolector de un día ("AAAA-MM-DD"). */
export const obtenerLogRecolector = (fecha, { signal } = {}) =>
  apiGet(`${RUTA}?${new URLSearchParams({ fecha })}`, { signal, comoTexto: true })

/** Configuración actual del recolector: { carpetaLogs }. */
export const leerConfiguracionRecolector = ({ signal } = {}) =>
  apiGet(`${RUTA}/configuracion`, { signal })

/** Guarda la carpeta de logs del recolector; devuelve la configuración guardada. */
export const guardarConfiguracionRecolector = (configuracion, { signal } = {}) =>
  apiPut(`${RUTA}/configuracion`, configuracion, { signal })
