/**
 * TabComunicaciones.jsx
 * ---------------------------------------------------------------------------
 * Vista completa de la pestaña "Coms" dentro del módulo Medidores: combina
 * la tarjeta de conexión con el medidor (ConexionMedidor, cualquier usuario
 * con sesión, como lo permite la API) y el formulario de configuración de
 * comunicaciones (ConfiguracionComunicaciones), a todo el ancho.
 *
 * El menú lateral que tenía ("Transporte Protocolo", "MedidorQP" y "Visor
 * RxTx", solo decorativo) se retiró a petición del usuario.
 *
 * Rol en el sistema:
 * Es un componente de composición/layout; no maneja estado propio.
 * La configuración de comunicaciones (/api/ConfiguracionComs) es global y el
 * backend solo la entrega a SuperAdministrador y Administrador, así que el
 * formulario solo se muestra a ellos, que pueden editarla también desde
 * "Datos en línea" (por eso aquí no se usa `soloLectura`).
 */
import ConfiguracionComunicaciones from '../baseDatos/medidores/ConfiguracionComunicaciones'
import ConexionMedidor from './ConexionMedidor'

// rolId del SuperAdministrador y del Administrador (ver App.jsx).
const ROLES_ADMINISTRADOR = [1, 2]

// Props:
// - medidor: medidor seleccionado en el catálogo.
// - usuarioLogueado: usuario autenticado (para permisos por rol).
function TabComunicaciones({ medidor, usuarioLogueado }) {
  const esAdmin = ROLES_ADMINISTRADOR.includes(usuarioLogueado?.rolId)

  return (
    // Contenedor con scroll propio, para pantallas donde el formulario sea más alto que el viewport.
    <div className="flex-1 overflow-auto pt-4">
      {/* Conexión y formulario, uno debajo del otro a todo el ancho; cada uno
          trae su propia tarjeta blanca y título. */}
      <div className="flex w-full flex-col gap-6">
        {/* key: al cambiar de medidor se pide conectar de nuevo. */}
        <ConexionMedidor key={medidor.id} medidor={medidor} />
        {esAdmin && <ConfiguracionComunicaciones puedeEditar />}
      </div>
    </div>
  )
}

export default TabComunicaciones
