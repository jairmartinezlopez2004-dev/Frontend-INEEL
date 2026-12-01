/**
 * GraficaECharts.jsx
 * ---------------------------------------------------------------------------
 * Gráfica de Perfiles 5 Minutales hecha con Apache ECharts: una serie por
 * fase (líneas, o barras en variables de energía) sobre los periodos de la
 * consulta. La usa ConsultaPerfiles5M, que la carga bajo demanda.
 *
 * Qué trae de fábrica ECharts y aquí solo se configura:
 * - Zoom con la rueda del mouse o con dos dedos en el celular, y un
 *   minimapa (barra deslizante) con la serie completa debajo de la gráfica.
 * - Leyenda que oculta o muestra cada fase (y la capa de eventos).
 * - Carril de eventos registrados debajo de la gráfica (`markArea` en una
 *   rejilla aparte, mismo eje y zoom): un tramo rojo por periodo con el
 *   número de eventos, sin tapar los datos; el detalle va en el tooltip.
 * - Barra de herramientas: acercar con recuadro, restaurar y guardar imagen.
 * - Reducción de puntos (`sampling: 'lttb'`) para dibujar miles de lecturas
 *   sin perder los picos.
 *
 * El zoom se sincroniza en ambos sentidos con el tramo visible de la vista
 * (`ventana`), para que el resumen, la tabla y los botones de navegación
 * coincidan con lo que muestra la gráfica.
 */
import { useEffect, useMemo, useRef } from 'react'
// Importación por partes: solo se agregan al paquete los tipos de gráfica y
// componentes que se usan (la librería completa pesa más del doble).
import * as echarts from 'echarts/core'
import { BarChart, LineChart } from 'echarts/charts'
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  ToolboxComponent,
  TooltipComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { FASES, formatoValor } from '../../services/medicion5MService'

echarts.use([
  BarChart,
  LineChart,
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  ToolboxComponent,
  TooltipComponent,
  CanvasRenderer,
])

// Colores de texto, rejilla y ejes (tonos slate de Tailwind), recesivos frente a los datos.
const TINTA = '#334155'
const TINTA_SUAVE = '#64748b'
const REJILLA = '#e2e8f0'

// Colores de la capa de eventos (tonos red de Tailwind).
const ROJO = '#dc2626'
const ROJO_OSCURO = '#b91c1c'

// Eventos que se listan en el tooltip; el resto se resume con "… y N más".
const MAX_EVENTOS_TOOLTIP = 8

/**
 * Agrupa los marcadores que cubren el mismo tramo (p. ej. varios eventos del
 * mismo día): [{ inicio, fin, textos }]. Así cada banda se dibuja una sola vez.
 */
function agruparMarcadores(marcadores) {
  const grupos = new Map()
  for (const { inicio, fin, texto } of marcadores) {
    const clave = `${inicio}-${fin}`
    if (!grupos.has(clave)) grupos.set(clave, { inicio, fin, textos: [] })
    grupos.get(clave).textos.push(texto)
  }
  return [...grupos.values()]
}

/** Escapa texto para meterlo en el HTML del tooltip. */
function escaparHtml(texto) {
  return String(texto).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
}

/**
 * Tramo { desde, hasta } (índices de periodo) del zoom actual de la gráfica.
 * ECharts siempre informa el zoom en porcentaje (`start`, `end`).
 */
function tramoDelZoom(grafica, totalPeriodos) {
  const zoom = grafica.getOption().dataZoom?.[0]
  if (!zoom) return null
  const ultimo = totalPeriodos - 1
  return { desde: Math.round((zoom.start / 100) * ultimo), hasta: Math.round((zoom.end / 100) * ultimo) }
}

/** Lleva el zoom de la gráfica al tramo dado (null = todo) si no está ya ahí. */
function aplicarVentana(grafica, tramo, totalPeriodos) {
  const actual = tramoDelZoom(grafica, totalPeriodos)
  if (!actual) return
  const desde = tramo?.desde ?? 0
  const hasta = tramo?.hasta ?? totalPeriodos - 1
  if (actual.desde === desde && actual.hasta === hasta) return
  grafica.dispatchAction({ type: 'dataZoom', startValue: desde, endValue: hasta })
}

/**
 * Crea la instancia de ECharts sobre un <div>, le aplica `opcion` cada vez que
 * cambia, la ajusta al ancho del contenedor y la libera al desmontar.
 * Devuelve la ref del <div> y la ref de la instancia (para eventos y acciones).
 */
function useECharts(opcion, alAplicar) {
  const contenedorRef = useRef(null)
  const graficaRef = useRef(null)

  // Montaje: una sola instancia por <div>; ResizeObserver la redimensiona.
  useEffect(() => {
    const grafica = echarts.init(contenedorRef.current)
    graficaRef.current = grafica
    const observador = new ResizeObserver(() => grafica.resize())
    observador.observe(contenedorRef.current)
    return () => {
      observador.disconnect()
      grafica.dispose()
    }
  }, [])

  // `notMerge` reemplaza la configuración completa (p. ej. al cambiar de fases).
  useEffect(() => {
    graficaRef.current.setOption(opcion, { notMerge: true })
    alAplicar?.(graficaRef.current)
    // alAplicar se omite a propósito: solo se reaplica cuando cambia la configuración.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opcion])

  return { contenedorRef, graficaRef }
}

// Props:
// - periodos: arreglo ordenado de { clave, etiqueta } (todos los de la consulta).
// - seriesCrudas: `resultado.series` de la consulta: [{ fase, puntos }].
// - unidad: unidad de la variable.
// - tipoValor: qué es cada valor ("Lectura", "Promedio" o "Total"); va en el eje Y.
// - comoBarras: true para variables de energía (cantidad por periodo -> barras).
// - marcadores: [{ inicio, fin, texto }] con índices de `periodos` (eventos).
// - ventana: tramo visible { desde, hasta } o null; se sincroniza con el zoom.
// - onCambiarVentana: callback con el tramo nuevo cuando el usuario hace zoom.
export default function GraficaECharts({
  periodos,
  seriesCrudas,
  unidad,
  tipoValor,
  comoBarras,
  marcadores,
  ventana,
  onCambiarVentana,
}) {
  // Los marcadores llegan como arreglo nuevo en cada render; su texto JSON
  // sirve de dependencia para no rehacer la gráfica si no cambiaron.
  const claveMarcadores = JSON.stringify(marcadores)

  const opcion = useMemo(() => {
    const etiquetas = periodos.map((p) => p.etiqueta)
    const series = seriesCrudas.map(({ fase, puntos }) => {
      const { nombre, color } = FASES.find((f) => f.id === fase)
      const valores = new Map(puntos.map((p) => [p.clave, p.valor]))
      return {
        name: `Fase ${nombre}`,
        type: comoBarras ? 'bar' : 'line',
        data: periodos.map((p) => valores.get(p.clave) ?? null),
        itemStyle: { color, borderRadius: comoBarras ? [4, 4, 0, 0] : 0 },
        lineStyle: { width: 2 },
        showSymbol: false,
        connectNulls: false,
        sampling: 'lttb',
        barGap: '10%',
      }
    })

    // Carril de eventos: una franja delgada DEBAJO de la gráfica, con el mismo
    // eje de tiempo, en vez de bandas encima de los datos (con agrupaciones
    // grandes la banda abarcaba el periodo completo y tapaba las barras).
    // Es una serie sin valores (null en cada periodo) en su propia rejilla,
    // para que la leyenda pueda ocultarla y el tooltip responda también al
    // pasar el mouse por el carril. Cada tramo lleva solo el número de
    // eventos; el detalle va en el tooltip y en la tabla de eventos.
    const grupos = agruparMarcadores(marcadores)
    const hayEventos = grupos.length > 0
    // Textos de eventos por índice de periodo, para el tooltip.
    const eventosPorPeriodo = new Map()
    for (const { inicio, fin, textos } of grupos) {
      for (let i = inicio; i <= fin; i++) {
        eventosPorPeriodo.set(i, [...(eventosPorPeriodo.get(i) ?? []), ...textos])
      }
    }
    if (hayEventos) {
      series.push({
        name: 'Eventos',
        type: 'line',
        xAxisIndex: 1,
        yAxisIndex: 1,
        data: periodos.map(() => null),
        showSymbol: false,
        itemStyle: { color: ROJO },
        markArea: {
          silent: true,
          itemStyle: { color: 'rgba(220, 38, 38, 0.14)', borderColor: ROJO, borderWidth: 1 },
          label: {
            position: 'inside',
            formatter: ({ name }) => `{badge|${name}}`,
            rich: {
              badge: {
                color: '#ffffff',
                backgroundColor: ROJO,
                borderRadius: 8,
                padding: [2, 5],
                fontSize: 10,
                fontWeight: 'bold',
                lineHeight: 11,
              },
            },
          },
          data: grupos.map((g) => [
            { name: String(g.textos.length), xAxis: etiquetas[g.inicio] },
            { xAxis: etiquetas[g.fin] },
          ]),
        },
      })
    }

    // Eje X común a la gráfica y al carril (mismos periodos, mismo zoom).
    const ejeX = {
      type: 'category',
      data: etiquetas,
      boundaryGap: comoBarras,
      axisLine: { lineStyle: { color: REJILLA } },
      axisLabel: { color: TINTA_SUAVE },
    }

    return {
      animation: false,
      // Gráfica arriba y, si hay eventos, el carril debajo; las etiquetas de
      // fecha van bajo el carril. `top` deja lugar a la barra de herramientas.
      grid: hayEventos
        ? [
            { left: 64, right: 24, top: 64, bottom: 122 },
            { left: 64, right: 24, height: 22, bottom: 84 },
          ]
        : [{ left: 64, right: 24, top: 64, bottom: 72 }],
      // La línea guía del mouse cruza la gráfica y el carril a la vez.
      axisPointer: { link: [{ xAxisIndex: 'all' }] },
      legend: { top: 0, left: 0, textStyle: { color: TINTA }, icon: 'roundRect' },
      // Tooltip del eje: valores de cada fase y, si el periodo cae en una
      // banda, la lista de sus eventos.
      tooltip: {
        trigger: 'axis',
        // El tooltip no se sale del recuadro de la gráfica.
        confine: true,
        formatter: (params) => {
          const lineas = params
            .filter((p) => p.seriesName !== 'Eventos')
            .map(
              (p) =>
                `<div style="display:flex;justify-content:space-between;gap:16px">` +
                `<span>${p.marker}${escaparHtml(p.seriesName)}</span>` +
                `<b>${p.value == null ? '—' : `${formatoValor(p.value)} ${escaparHtml(unidad)}`}</b></div>`,
            )
          // Con agrupaciones grandes (semana, mes) puede haber decenas de
          // eventos: se listan los primeros y se indica cuántos faltan.
          const eventos = eventosPorPeriodo.get(params[0]?.dataIndex) ?? []
          const visibles = eventos.slice(0, MAX_EVENTOS_TOOLTIP)
          const restantes = eventos.length - visibles.length
          const bloqueEventos =
            eventos.length > 0
              ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid ${REJILLA};color:${ROJO_OSCURO}">` +
                `<b>${eventos.length === 1 ? '1 evento registrado' : `${eventos.length} eventos registrados`}</b>` +
                visibles.map((t) => `<div style="max-width:320px;white-space:normal">• ${escaparHtml(t)}</div>`).join('') +
                (restantes > 0
                  ? `<div style="margin-top:4px;color:${TINTA_SUAVE}">… y ${restantes} más (ver la tabla de eventos)</div>`
                  : '') +
                `</div>`
              : ''
          return `<div style="margin-bottom:4px;color:${TINTA}">${escaparHtml(params[0]?.axisValueLabel ?? '')}</div>${lineas.join('')}${bloqueEventos}`
        },
      },
      // Barra de herramientas: íconos grandes en azul dentro de un recuadro, para
      // que se distingan de la gráfica; al pasar el mouse se oscurecen y
      // muestran su nombre en una etiqueta oscura debajo.
      toolbox: {
        right: 0,
        top: 0,
        itemSize: 20,
        itemGap: 14,
        padding: [8, 12],
        backgroundColor: '#eff6ff', // blue-50
        borderColor: '#bfdbfe', // blue-200
        borderWidth: 1,
        borderRadius: 8,
        iconStyle: { borderColor: '#2563eb', borderWidth: 1.8 }, // blue-600
        emphasis: {
          iconStyle: {
            borderColor: '#1e3a8a', // blue-900
            textPosition: 'bottom',
            textFill: '#ffffff',
            textBackgroundColor: '#1e293b', // slate-800
            textPadding: [4, 8],
            textBorderRadius: 4,
            textFontSize: 12,
          },
        },
        feature: {
          dataZoom: { yAxisIndex: 'none', title: { zoom: 'Acercar con recuadro', back: 'Deshacer acercamiento' } },
          restore: { title: 'Ver todo' },
          saveAsImage: { title: 'Guardar imagen', name: 'perfil-5-minutal' },
        },
      },
      // Con carril, las fechas se muestran solo bajo el carril.
      xAxis: hayEventos
        ? [
            { ...ejeX, gridIndex: 0, axisLabel: { show: false }, axisTick: { show: false } },
            { ...ejeX, gridIndex: 1, axisLine: { lineStyle: { color: '#cbd5e1' } } },
          ]
        : [ejeX],
      yAxis: [
        {
          type: 'value',
          // En líneas la escala se ajusta a los datos; en barras arranca en cero.
          scale: !comoBarras,
          name: tipoValor ? `${tipoValor}${unidad ? ` (${unidad})` : ''}` : unidad,
          nameTextStyle: { color: TINTA_SUAVE },
          axisLabel: { color: TINTA_SUAVE, formatter: (v) => formatoValor(v) },
          splitLine: { lineStyle: { color: REJILLA } },
        },
        // Carril: sin escala, solo el rótulo "Eventos" a la izquierda.
        ...(hayEventos
          ? [
              {
                type: 'value',
                gridIndex: 1,
                min: 0,
                max: 1,
                axisLabel: { show: false },
                axisTick: { show: false },
                axisLine: { show: false },
                splitLine: { show: false },
                name: 'Eventos',
                nameLocation: 'middle',
                nameRotate: 0,
                // Separación para que el rótulo no se encime con un distintivo en el primer periodo.
                nameGap: 20,
                nameTextStyle: { color: ROJO_OSCURO, fontSize: 11, fontWeight: 'bold', align: 'right' },
              },
            ]
          : []),
      ],
      // "inside" = rueda del mouse y gestos; "slider" = minimapa inferior.
      // Ambos mueven la gráfica y el carril juntos.
      dataZoom: [
        { type: 'inside', xAxisIndex: hayEventos ? [0, 1] : [0] },
        { type: 'slider', xAxisIndex: hayEventos ? [0, 1] : [0], height: 24, bottom: 16, borderColor: REJILLA },
      ],
      series,
    }
    // claveMarcadores representa a `marcadores`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodos, seriesCrudas, unidad, tipoValor, comoBarras, claveMarcadores])

  // La ventana más reciente, para reaplicarla después de rehacer la gráfica.
  // Se actualiza en un efecto declarado antes de useECharts, así que ya está
  // al día cuando este aplica la configuración.
  const ventanaRef = useRef(ventana)
  useEffect(() => {
    ventanaRef.current = ventana
  })

  const { contenedorRef, graficaRef } = useECharts(opcion, (grafica) =>
    aplicarVentana(grafica, ventanaRef.current, periodos.length),
  )

  // Zoom hecho en la gráfica -> tramo visible de la vista (resumen y tabla lo siguen).
  useEffect(() => {
    const grafica = graficaRef.current
    const alHacerZoom = () => {
      const tramo = tramoDelZoom(grafica, periodos.length)
      const esTodo = tramo.desde <= 0 && tramo.hasta >= periodos.length - 1
      onCambiarVentana(esTodo ? null : tramo)
    }
    grafica.on('datazoom', alHacerZoom)
    return () => grafica.off('datazoom', alHacerZoom)
  }, [graficaRef, periodos, onCambiarVentana])

  // Tramo cambiado fuera de la gráfica (botones de navegación o "Ver en la
  // gráfica") -> zoom.
  const desde = ventana?.desde
  const hasta = ventana?.hasta
  useEffect(() => {
    aplicarVentana(graficaRef.current, desde === undefined ? null : { desde, hasta }, periodos.length)
  }, [graficaRef, desde, hasta, periodos])

  // 400 px: la gráfica conserva su alto aunque se agregue el carril de eventos.
  return <div ref={contenedorRef} className="h-[400px] w-full" />
}
