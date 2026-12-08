/**
 * conexionMedidorService.js
 * ---------------------------------------------------------------------------
 * Conexión con un medidor a través del backend:
 *
 *   POST /ConexionMedidor/conectar  { idMedidor }
 *     -> 200 { conectado: true,  mensaje }   conexión establecida
 *     -> 503 { conectado: false, mensaje }   el medidor no respondió
 *     -> 404 { mensaje }                     no existe el medidor
 *
 * Lo puede usar cualquier usuario con sesión (el backend responde 401 sin
 * sesión). La conexión es por puerto serial o Ethernet (con RF si así
 * está configurado); el puerto COM, los baudios y el timeout no se envían: el
 * backend los lee de Jsons/TransporteConfig.json y Jsons/ProtocoloConfig.json,
 * y toma dirRed y dirRF del medidor en la base de datos.
 */
import { ApiError, apiPost } from './api'

/**
 * Pide al backend que conecte con el medidor.
 *
 * @param {number} idMedidor - Identificador del medidor (MedidorQP.idMedidor).
 * @param {object} [opciones]
 * @param {AbortSignal} [opciones.signal] - Para cancelar si el usuario sale de la vista.
 * @returns {Promise<string>} Mensaje de confirmación del backend.
 * @throws {ApiError} Si no se pudo conectar (503) o la petición falló.
 */
export async function conectarMedidor(idMedidor, { signal } = {}) {
  const respuesta = await apiPost(
    '/ConexionMedidor/conectar',
    { idMedidor: Number(idMedidor) },
    { signal },
  )
  return respuesta?.mensaje ?? 'Conexión establecida.'
}

/**
 * Pide al backend que envíe al medidor la trama de sincronización: conecta
 * y, si conectó, llama a Sincronizar de la DLL con el punto (PuntosIO)
 * configurado en el servidor (Sincronizacion:Punto:IdPunto).
 *
 *   POST /ConexionMedidor/sincronizar  { idMedidor }
 *     -> 200 { conectado: true,  sincronizado: true,  mensaje }
 *     -> 503 { conectado, sincronizado: false, mensaje }  no conectó o no sincronizó
 *     -> 404 { mensaje }                                   no existe el medidor
 *
 * @param {number} idMedidor - Identificador del medidor (MedidorQP.idMedidor).
 * @param {object} [opciones]
 * @param {AbortSignal} [opciones.signal] - Para cancelar si el usuario sale de la vista.
 * @returns {Promise<string>} Mensaje de confirmación del backend.
 * @throws {ApiError} Si no se pudo conectar o sincronizar (503) o la petición falló.
 */
export async function sincronizarMedidor(idMedidor, { signal } = {}) {
  const respuesta = await apiPost(
    '/ConexionMedidor/sincronizar',
    { idMedidor: Number(idMedidor) },
    { signal },
  )
  return respuesta?.mensaje || 'Medidor sincronizado.'
}

/**
 * Rutas de lectura por grupo funcional (PuntosIO.IdGF) y el método de la DLL
 * que usa el backend en cada una. Todas reciben { idMedidor } y leen todos
 * los puntos activos (Edo = 1) del grupo; el frontend no envía la lista.
 */
export const GRUPOS_LECTURA = {
  instantaneos: { idGF: 1, descripcion: 'instantáneos' }, // SolInstT
  variables5min: { idGF: 2, descripcion: 'variables 5 minutales' }, // SolUV5M
  consumos: { idGF: 3, descripcion: 'consumos' }, // SolConsumos
  calidadpotencia: { idGF: 5, descripcion: 'calidad de la potencia' }, // SolCalPot
}

/**
 * Secciones de "Puntos de ajuste" (solo lectura por ahora). Usan la misma
 * forma que las lecturas por grupo ({ idMedidor } -> [{ idGE, tag,
 * descripcion, valor }]) y además cada punto trae `tipoDato` (FLOAT32, Int16,
 * STRING o BCD); el backend filtra por IdGF e IdGE.
 */
export const SECCIONES_PUNTOS_AJUSTE = {
  multiplicadores: { descripcion: 'multiplicadores' }, // SolMult (IdGF 4, IdGE 6)
  limitesalarmas: { descripcion: 'límites de alarmas' }, // SolLimAlarms (IdGF 4, IdGE 7)
  identificadores: { descripcion: 'identificadores' }, // SolIDs (IdGF 4, IdGE 8 y 9)
  fechahora: { descripcion: 'fecha y hora' }, // SolFechaHora (IdGF 4, IdGE 10)
  firmware: { descripcion: 'firmware' }, // SolFirmware (IdGF 8, IdGE 13)
}

/**
 * Pide al backend la lectura en línea de un grupo de puntos del medidor:
 * conecta y llama al método de la DLL que corresponde al grupo.
 *
 *   POST /ConexionMedidor/<grupo>  { idMedidor }
 *     -> 200 [{ idGE, tag, descripcion, valor }]  solo los puntos leídos
 *     -> 503 { mensaje }  no conectó, no leyó, no hay puntos activos o el
 *            puerto estuvo ocupado más de 30 s (conviene reintentar)
 *     -> 404 { mensaje }  no existe el medidor
 *
 * `idGE` es el grupo eléctrico (en puntos por fase: 1 = A, 2 = B, 3 = C) y
 * `valor` es null cuando la DLL no devolvió valor para ese punto. El 200 no
 * trae mensaje, así que el de éxito lo pone el frontend.
 *
 * @param {string} grupo - Clave de GRUPOS_LECTURA o de SECCIONES_PUNTOS_AJUSTE.
 * @param {number} idMedidor - Identificador del medidor (MedidorQP.idMedidor).
 * @param {object} [opciones]
 * @param {AbortSignal} [opciones.signal] - Para cancelar si el usuario sale de la vista.
 * @returns {Promise<{ mensaje: string, puntos: Array<{ idGE: number, tag: string, descripcion: string, valor: number|null }> }>}
 * @throws {ApiError} Si no se pudo conectar o leer (503) o la petición falló.
 */
export async function solicitarLecturaGrupo(grupo, idMedidor, { signal } = {}) {
  const definicion = GRUPOS_LECTURA[grupo] ?? SECCIONES_PUNTOS_AJUSTE[grupo]
  if (!definicion) throw new Error(`Grupo de lectura desconocido: ${grupo}`)
  const respuesta = await apiPost(
    `/ConexionMedidor/${grupo}`,
    { idMedidor: Number(idMedidor) },
    { signal },
  )
  return {
    mensaje: `Lectura de ${definicion.descripcion} completada.`,
    puntos: Array.isArray(respuesta) ? respuesta : [],
  }
}

/**
 * Pide al backend solo los armónicos elegidos: una variable (voltaje o
 * corriente) en las fases indicadas. El backend conecta y llama a
 * SolArmonicos de la DLL por cada punto pedido (ARM_VA..ARM_VC o
 * ARM_IA..ARM_IC).
 *
 *   POST /ConexionMedidor/armonicos  { idMedidor, variable: 'V'|'I', fases: [1, 2, 3] }
 *     -> 200 [{ idGE, tag, descripcion, valores: number[] }]  ordenado por idGE
 *     -> 400 { mensaje }  variable o fases no válidas
 *     -> 503 { mensaje }  no conectó, algún punto no devolvió valores, falta
 *            el punto activo de alguna fase o el puerto estuvo ocupado
 *     -> 404 { mensaje }  no existe el medidor
 *
 * `idGE` es la fase (1 = A, 2 = B, 3 = C) y `valores` conserva el orden en
 * que la DLL entrega los armónicos. Ya no hay lecturas parciales: si algo
 * falla, el backend solo manda el mensaje.
 *
 * @param {number} idMedidor - Identificador del medidor (MedidorQP.idMedidor).
 * @param {object} seleccion
 * @param {'V'|'I'} seleccion.variable - Voltaje o corriente.
 * @param {number[]} seleccion.fases - IdGE de las fases pedidas (1 = A, 2 = B, 3 = C).
 * @param {object} [opciones]
 * @param {AbortSignal} [opciones.signal] - Para cancelar si el usuario sale de la vista.
 * @returns {Promise<{ mensaje: string, puntos: Array<{ idGE: number, tag: string, descripcion: string, valores: number[] }> }>}
 * @throws {ApiError} Si no se pudo leer (400, 404, 503) o la petición falló.
 */
export async function solicitarArmonicos(idMedidor, { variable, fases }, { signal } = {}) {
  const respuesta = await apiPost(
    '/ConexionMedidor/armonicos',
    { idMedidor: Number(idMedidor), variable, fases },
    { signal },
  )
  return {
    mensaje: 'Lectura de armónicos completada.',
    puntos: Array.isArray(respuesta) ? respuesta : [],
  }
}

/**
 * Lee los fasores del medidor: POST /ConexionMedidor/fasores { idMedidor }.
 * El backend lee en una sola conexión VA..VC, IA..IC, FPA..FPC, PA..PC y
 * PRA..PRC, y devuelve por fase (A, B, C) el voltaje (V), la corriente (A),
 * el factor de potencia (ya entre -1 y 1), φ (anguloFactorPotencia), el
 * cuadrante, el tipo de carga y los ángulos del diagrama (anguloVoltaje y
 * anguloCorriente, en grados, de 0 a 360, crecen en sentido horario con 0° a
 * la derecha: VA 0°, VB 120°, VC 240°), además de potenciaActiva y
 * potenciaReactiva tal como las entrega la DLL, sin escalar. Lo que no
 * llegó viene en null.
 *
 * @returns {Promise<{ mensaje: string, completa: boolean, fases: object[] }>}
 *   completa = false si fue un 503 que aun así trae algún valor.
 * @throws {ApiError} Si no se leyó nada o la petición falló.
 */
export async function solicitarFasores(idMedidor, { signal } = {}) {
  try {
    const respuesta = await apiPost('/ConexionMedidor/fasores', { idMedidor: Number(idMedidor) }, { signal })
    return {
      mensaje: respuesta?.mensaje || 'Lectura de fasores completada.',
      completa: true,
      fases: Array.isArray(respuesta?.fases) ? respuesta.fases : [],
    }
  } catch (err) {
    // Lectura parcial: 503 con algunas fases o valores leídos. Se conservan.
    const fases = err instanceof ApiError && Array.isArray(err.datos?.fases) ? err.datos.fases : []
    const algunValor = fases.some((f) => [f.voltaje, f.corriente, f.factorPotencia].some((v) => v != null))
    if (err.httpStatus === 503 && algunValor) {
      return { mensaje: err.datos?.mensaje || err.message, completa: false, fases }
    }
    throw err
  }
}
