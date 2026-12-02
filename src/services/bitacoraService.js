/**
 * bitacoraService.js
 * ---------------------------------------------------------------------------
 * Acceso al WebService para consultar la bitácora (log) del backend
 * (controlador LogsController): cada petición, inicio de sesión, cambio en la
 * base de datos o error que registra la API, guardado en un archivo por día.
 *
 * Endpoint usado:
 *   GET /Logs/buscar?desde&hasta&nivel&buscar&pagina&tamanoPagina&orden
 *     -> 200 { desde, hasta, pagina, tamanoPagina, total, totalPaginas,
 *              entradas: [{ fechaHora, nivel, texto }] }
 *     -> 400 { mensaje }  rango inválido (más de 366 días, invertido, etc.)
 *
 * El backend lo permite a SuperAdministrador y Administrador; en la UI solo
 * se ofrece al SuperAdministrador.
 */
import { apiGet } from './api'

// Ruta del WebService usada en este módulo (relativa a la URL base).
const RUTA = '/Logs/buscar'

// Límites del backend.
export const MAX_DIAS_BITACORA = 366
export const ENTRADAS_POR_PAGINA = 100

// Quita la cabecera "yyyy-MM-dd HH:mm:ss [NIV] " para dejar solo el mensaje
// (la fecha y el nivel se muestran en sus propias columnas).
const CABECERA = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} \[[A-Z]{3}\] ?/

/**
 * Busca entradas de la bitácora en un rango de días.
 * @param {{ desde: string, hasta: string, nivel?: string, buscar?: string,
 *           pagina?: number, orden?: 'recientes'|'antiguos' }} filtros
 *   Fechas en "yyyy-MM-dd"; nivel INF, WRN, ERR o FTL (vacío = todos).
 * @returns {Promise<{ total: number, totalPaginas: number, pagina: number,
 *   entradas: Array<{ fechaHora: string, nivel: string, mensaje: string }> }>}
 */
export async function buscarBitacora(
  { desde, hasta, nivel = '', buscar = '', pagina = 1, orden = 'recientes' },
  { signal } = {},
) {
  const parametros = new URLSearchParams({
    desde,
    hasta,
    pagina: String(pagina),
    tamanoPagina: String(ENTRADAS_POR_PAGINA),
    orden,
  })
  if (nivel) parametros.set('nivel', nivel)
  if (buscar.trim()) parametros.set('buscar', buscar.trim())

  const r = await apiGet(`${RUTA}?${parametros}`, { signal })
  return {
    total: r.total,
    totalPaginas: r.totalPaginas,
    pagina: r.pagina,
    entradas: r.entradas.map((e) => ({
      fechaHora: e.fechaHora,
      nivel: e.nivel,
      mensaje: e.texto.replace(CABECERA, ''),
    })),
  }
}
