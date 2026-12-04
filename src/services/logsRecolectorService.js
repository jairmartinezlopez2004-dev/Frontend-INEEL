/**
 * logsRecolectorService.js
 * ---------------------------------------------------------------------------
 * Acceso al WebService para el botón «Ver logs» de la Bitácora de Recolección:
 * los archivos de log que escribe el programa recolector (uno por día,
 * Log_AAAA-MM-DD.txt en la carpeta RecolectorPQ:CarpetaLogs del servidor).
 * Se entregan en crudo y solo para lectura.
 *
 * Endpoint usado (solo SuperAdministrador y Administrador, backend e42f6fa).
 * El backend también ofrece GET /LogsRecolector/fechas, que aquí no hace falta:
 * el log se abre para el día ya elegido en la bitácora.
 *   GET /LogsRecolector?fecha=AAAA-MM-DD
 *     -> 200 texto plano: el archivo completo, tal cual
 *     -> 400 { mensaje }  falta la fecha o no tiene el formato AAAA-MM-DD
 *     -> 404 { mensaje }  no hay archivo de log para ese día
 */
import { apiGet } from './api'

// Ruta del WebService usada en este módulo (relativa a la URL base).
const RUTA = '/LogsRecolector'

/** Contenido completo, sin procesar, del log del recolector de un día ("AAAA-MM-DD"). */
export const obtenerLogRecolector = (fecha, { signal } = {}) =>
  apiGet(`${RUTA}?${new URLSearchParams({ fecha })}`, { signal, comoTexto: true })
