/**
 * configuracionComsService.js
 * ---------------------------------------------------------------------------
 * Configuración de comunicación con los medidores (/api/ConfiguracionComs).
 *
 * Es GLOBAL, no por medidor: el backend la guarda en dos archivos que usa la
 * DLL para hablar con cualquier medidor:
 *   - Jsons/ProtocoloConfig.json  -> GET/PUT /ConfiguracionComs/protocolo
 *       { id (1 ComsCEC, 2 Modbus RTU), tipoTransporte (1 serial, 2 Ethernet), dataPacker (0..4),
 *         usarRF, pubTramasRxTx, timeoutRx (ms) }
 *   - Jsons/TransporteConfig.json -> GET/PUT /ConfiguracionComs/transporte
 *       { serialParams: { com, baudRate, paridad, bitsDatos, bitsParo, timeout },
 *         ethernetParams: { ip, port, timeout } }
 *
 * Solo SuperAdministrador y Administrador (el rol Usuario recibe 403).
 * El PUT reemplaza el archivo completo, por eso se envía el objeto entero leído
 * con GET y modificado. El cambio se aplica en la siguiente operación con un
 * medidor (conectar, sincronizar o lectura en línea), sin reiniciar la API.
 */
import { apiGet, apiPut } from './api'

const RUTA = '/ConfiguracionComs'

/** Lee ProtocoloConfig.json. */
export const leerProtocolo = ({ signal } = {}) => apiGet(`${RUTA}/protocolo`, { signal })

/** Lee TransporteConfig.json. */
export const leerTransporte = ({ signal } = {}) => apiGet(`${RUTA}/transporte`, { signal })

/** Guarda ProtocoloConfig.json completo; devuelve lo guardado (400 si algún valor no es válido). */
export const guardarProtocolo = (protocolo) => apiPut(`${RUTA}/protocolo`, protocolo)

/** Guarda TransporteConfig.json completo; devuelve lo guardado (400 si algún valor no es válido). */
export const guardarTransporte = (transporte) => apiPut(`${RUTA}/transporte`, transporte)
