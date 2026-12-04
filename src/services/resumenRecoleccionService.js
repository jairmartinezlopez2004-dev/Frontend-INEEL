/**
 * resumenRecoleccionService.js
 * ---------------------------------------------------------------------------
 * Acceso al WebService para la "Bitácora de Recolección": el resumen diario
 * que deja el programa de recolección en la tabla ResumenRecoleccion (por
 * controlador, medidor, variable y fase, si se recolectó completo, incompleto
 * o sin datos). Es solo de lectura: la API nunca escribe en esa tabla.
 *
 * Endpoints usados (solo SuperAdministrador y Administrador):
 *   GET /ResumenRecoleccion/fechas
 *     -> 200 ["AAAA-MM-DD", ...] días con recolección, del más reciente al más antiguo
 *   GET /ResumenRecoleccion?fecha=AAAA-MM-DD
 *     -> 200 [{ id, idCtrlRF, idMedidor, fecha, idVar5M, fase, horaInicioRec,
 *               horaFinRec, duracionRec, resultado }]   las columnas de la tabla,
 *            ordenadas por controlador, medidor, variable y fase. En idCtrlRF,
 *            idMedidor e idVar5M va el NOMBRE (controlador, medidor, variable),
 *            o el id como texto si ese registro ya no existe (backend e6d62c0).
 *     -> 400 { mensaje }  falta la fecha o no tiene el formato AAAA-MM-DD
 */
import { apiGet } from './api'

// Ruta del WebService usada en este módulo (relativa a la URL base).
const RUTA = '/ResumenRecoleccion'

/** Días que tienen recolección ("AAAA-MM-DD"), del más reciente al más antiguo. */
export const obtenerFechasRecoleccion = ({ signal } = {}) => apiGet(`${RUTA}/fechas`, { signal })

/** Filas del resumen de un día ("AAAA-MM-DD"); arreglo vacío si ese día no hubo recolección. */
export const obtenerResumenRecoleccion = (fecha, { signal } = {}) =>
  apiGet(`${RUTA}?${new URLSearchParams({ fecha })}`, { signal })
