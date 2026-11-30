import { useState, useEffect, useMemo } from 'react'
import { downloadExcel } from '../utils/exportExcel'

const PROYECTADO_KEY = 'taberna_proyectado_semanal_v1'

const DIAS_SEMANA = [
  { key: 'lun', label: 'Lunes', jsDay: 1 },
  { key: 'mar', label: 'Martes', jsDay: 2 },
  { key: 'mie', label: 'Miércoles', jsDay: 3 },
  { key: 'jue', label: 'Jueves', jsDay: 4 },
  { key: 'vie', label: 'Viernes', jsDay: 5 },
  { key: 'sab', label: 'Sábado', jsDay: 6 },
  { key: 'dom', label: 'Domingo', jsDay: 0 }
]

/** Devuelve el lunes (00:00:00) de la semana de la fecha dada */
function getMondayOfWeek(date) {
  const d = new Date(date)
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  d.setHours(0, 0, 0, 0)
  return d
}

/** Formatea YYYY-MM-DD en hora local */
function toLocalISODate(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Formatea monto estilo contabilidad: signo negativo antes del $ */
function formatAccounting(val) {
  const num = Number(val || 0)
  const abs = Math.abs(num).toFixed(2)
  return {
    sign: num < -0.004 ? '-$' : '$',
    amount: abs
  }
}

/**
 * Calcula el color de fondo para la celda Diferencia replicando la escala condicional:
 * rojo (< 0), naranja/durazno (bajo), amarillo (medio), verde (alto).
 */
function getDiferenciaColor(diff, maxPosDiff) {
  if (diff < -0.004) {
    return '#f8696b' // Rojo para valores negativos
  }
  const maxVal = maxPosDiff > 0 ? maxPosDiff : 1
  const ratio = Math.min(Math.max(diff / maxVal, 0), 1)
  if (ratio < 0.35) {
    return '#fbaa77' // Naranja / durazno
  }
  if (ratio < 0.7) {
    return '#ffeb84' // Amarillo
  }
  return '#a9d08e' // Verde claro/medio
}

export default function ReporteSemanalVentas({ ventas = [], products = [] }) {
  const [weekStart, setWeekStart] = useState(() => getMondayOfWeek(new Date()))
  const [incluirFinSemana, setIncluirFinSemana] = useState(true)
  const [soloConVentas, setSoloConVentas] = useState(true)
  const [busqueda, setBusqueda] = useState('')
  const [hoverIdx, setHoverIdx] = useState(null)

  const [proyectados, setProyectados] = useState(() => {
    try {
      const saved = localStorage.getItem(PROYECTADO_KEY)
      return saved ? JSON.parse(saved) : {}
    } catch {
      return {}
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(PROYECTADO_KEY, JSON.stringify(proyectados))
    } catch { /* ignore quota */ }
  }, [proyectados])

  const diasActivos = useMemo(
    () => (incluirFinSemana ? DIAS_SEMANA : DIAS_SEMANA.slice(0, 5)),
    [incluirFinSemana]
  )

  const weekEnd = useMemo(() => {
    const end = new Date(weekStart)
    end.setDate(end.getDate() + (incluirFinSemana ? 6 : 4))
    end.setHours(23, 59, 59, 999)
    return end
  }, [weekStart, incluirFinSemana])

  const rangoLabel = useMemo(() => {
    const opts = { day: '2-digit', month: 'short', year: 'numeric' }
    return `${weekStart.toLocaleDateString('es-SV', opts)} — ${weekEnd.toLocaleDateString('es-SV', opts)}`
  }, [weekStart, weekEnd])

  // Agrupar ventas de la semana seleccionada por producto y día
  const rows = useMemo(() => {
    const map = {}

    // Inicializar catálogo si se desea mostrar todos los productos
    if (!soloConVentas) {
      products.forEach(p => {
        const nombre = (p.name || '').trim()
        if (!nombre) return
        if (!map[nombre]) {
          map[nombre] = {
            producto: nombre,
            lun: 0, mar: 0, mie: 0, jue: 0, vie: 0, sab: 0, dom: 0
          }
        }
      })
    }

    ventas.forEach(v => {
      const estado = (v.estado || '').toUpperCase()
      if (estado === 'ANULADO') return
      const fecha = v.fechaVenta ? new Date(v.fechaVenta) : null
      if (!fecha || fecha < weekStart || fecha > weekEnd) return

      const jsDay = fecha.getDay()
      const diaObj = DIAS_SEMANA.find(d => d.jsDay === jsDay)
      if (!diaObj) return
      if (!incluirFinSemana && (jsDay === 0 || jsDay === 6)) return

      const detalles = v.detalles || v.items || []
      detalles.forEach(d => {
        const nombre = (d.nombreProducto || d.name || 'Producto').trim()
        const cant = Number(d.cantidad || d.quantity || 1)
        const monto = Number(d.subtotal ?? (Number(d.precioUnitario || d.price || 0) * cant))
        if (!map[nombre]) {
          map[nombre] = {
            producto: nombre,
            lun: 0, mar: 0, mie: 0, jue: 0, vie: 0, sab: 0, dom: 0
          }
        }
        map[nombre][diaObj.key] += monto
      })
    })

    const q = busqueda.toLowerCase().trim()
    return Object.values(map)
      .filter(r => !q || r.producto.toLowerCase().includes(q))
      .map(r => {
        const total = diasActivos.reduce((acc, d) => acc + r[d.key], 0)
        const hasCustomProj = Object.prototype.hasOwnProperty.call(proyectados, r.producto)
        // Proyección por defecto: 80% del total (o $1.00 si no hay ventas) para dar referencia inicial
        const proyectado = hasCustomProj
          ? Number(proyectados[r.producto] || 0)
          : (total > 0 ? Number((total * 0.8).toFixed(2)) : 1.0)
        const diferencia = total - proyectado
        return { ...r, total, proyectado, diferencia }
      })
      .sort((a, b) => b.total - a.total || a.producto.localeCompare(b.producto))
  }, [ventas, products, weekStart, weekEnd, incluirFinSemana, soloConVentas, busqueda, diasActivos, proyectados])

  const maxPosDiff = useMemo(() => {
    const pos = rows.map(r => r.diferencia).filter(d => d > 0)
    return pos.length ? Math.max(...pos) : 1
  }, [rows])

  const totales = useMemo(() => {
    const acc = { lun: 0, mar: 0, mie: 0, jue: 0, vie: 0, sab: 0, dom: 0, total: 0, proyectado: 0, diferencia: 0 }
    rows.forEach(r => {
      diasActivos.forEach(d => { acc[d.key] += r[d.key] })
      acc.total += r.total
      acc.proyectado += r.proyectado
      acc.diferencia += r.diferencia
    })
    return acc
  }, [rows, diasActivos])

  function handleProyectadoChange(producto, val) {
    const num = parseFloat(val)
    setProyectados(prev => ({
      ...prev,
      [producto]: isNaN(num) || num < 0 ? 0 : num
    }))
  }

  function shiftWeek(days) {
    setWeekStart(prev => {
      const next = new Date(prev)
      next.setDate(next.getDate() + days)
      return next
    })
  }

  function handleExportExcel() {
    const headers = ['Producto', ...diasActivos.map(d => d.label), 'Total', 'Proyectado', 'Diferencia']
    const moneyCols = Array.from({ length: diasActivos.length + 3 }, (_, i) => i + 1)
    const excelRows = rows.map(r => [
      r.producto,
      ...diasActivos.map(d => Number(r[d.key].toFixed(2))),
      Number(r.total.toFixed(2)),
      Number(r.proyectado.toFixed(2)),
      Number(r.diferencia.toFixed(2))
    ])
    const totalRow = [
      'Total',
      ...diasActivos.map(d => Number(totales[d.key].toFixed(2))),
      Number(totales.total.toFixed(2)),
      Number(totales.proyectado.toFixed(2)),
      Number(totales.diferencia.toFixed(2))
    ]
    downloadExcel({
      filename: `reporte-semanal-${toLocalISODate(weekStart)}.xlsx`,
      title: 'Reporte Semanal de Ventas',
      headers,
      rows: excelRows,
      moneyCols,
      boldCols: [diasActivos.length + 1],
      diffColIndex: diasActivos.length + 3,
      maxPosDiff,
      totalRow
    })
  }

  // Datos para el gráfico de líneas (máximo 15 productos para legibilidad)
  const chartItems = useMemo(() => rows.slice(0, 15), [rows])
  const chartSvg = useMemo(() => {
    const width = 760
    const height = 280
    const pad = { top: 24, right: 28, bottom: 48, left: 62 }
    const plotW = width - pad.left - pad.right
    const plotH = height - pad.top - pad.bottom

    const maxVal = Math.max(
      1,
      ...chartItems.flatMap(r => [r.total, r.proyectado])
    )
    // Redondear techo hacia arriba de forma limpia
    const stepBase = maxVal <= 5 ? 0.5 : maxVal <= 20 ? 2 : maxVal <= 100 ? 10 : Math.pow(10, Math.floor(Math.log10(maxVal))) / 2
    const yMax = Math.ceil(maxVal / stepBase) * stepBase
    const tickCount = 6
    const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => (yMax / tickCount) * i)

    const getX = (i) => {
      if (chartItems.length <= 1) return pad.left + plotW / 2
      return pad.left + (i / (chartItems.length - 1)) * plotW
    }
    const getY = (val) => pad.top + plotH - (val / yMax) * plotH

    const totalPoints = chartItems.map((r, i) => `${getX(i)},${getY(r.total)}`).join(' ')
    const projPoints = chartItems.map((r, i) => `${getX(i)},${getY(r.proyectado)}`).join(' ')

    return { width, height, pad, plotW, plotH, yMax, yTicks, getX, getY, totalPoints, projPoints }
  }, [chartItems])

  return (
    <div className="rv-report-panel">
      {/* Barra de controles */}
      <div className="rv-section-header">
        <div>
          <h3 className="rv-section-title">📅 Reporte Semanal de Ventas</h3>
          <p className="rv-section-sub">Semana: {rangoLabel} · Comparativo de ventas diarias vs. proyectado</p>
        </div>
        <div className="rv-section-actions">
          <button type="button" className="rv-btn-clear" onClick={() => shiftWeek(-7)}>◀ Semana ant.</button>
          <button type="button" className="rv-btn-clear" onClick={() => setWeekStart(getMondayOfWeek(new Date()))}>Hoy</button>
          <button type="button" className="rv-btn-clear" onClick={() => shiftWeek(7)}>Semana sig. ▶</button>
          <button type="button" className="rv-btn-export" onClick={handleExportExcel}>⬇ Exportar Excel</button>
        </div>
      </div>

      <div className="rv-filtros">
        <div className="rv-filtro-grupo">
          <label>Buscar producto</label>
          <input
            type="text"
            placeholder="🔍 Filtrar producto..."
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
            className="rv-input"
          />
        </div>
        <div className="rv-filtro-grupo">
          <label>Días mostrados</label>
          <select
            value={incluirFinSemana ? '7' : '5'}
            onChange={e => setIncluirFinSemana(e.target.value === '7')}
            className="rv-select"
          >
            <option value="7">Lunes a Domingo (7 días)</option>
            <option value="5">Lunes a Viernes (5 días)</option>
          </select>
        </div>
        <div className="rv-filtro-grupo">
          <label>Productos</label>
          <select
            value={soloConVentas ? 'vendidos' : 'todos'}
            onChange={e => setSoloConVentas(e.target.value === 'vendidos')}
            className="rv-select"
          >
            <option value="vendidos">Solo con ventas en la semana</option>
            <option value="todos">Todo el catálogo</option>
          </select>
        </div>
      </div>

      {/* Hoja de Reporte estilo Excel + Gráfica */}
      <div className="rsw-sheet">
        {/* TABLA VERDE */}
        <div className="rsw-table-wrap">
          <table className="rsw-table">
            <thead>
              <tr>
                <th colSpan={diasActivos.length + 4} className="rsw-banner">
                  Reporte Semanal de Ventas
                </th>
              </tr>
              <tr className="rsw-col-headers">
                <th className="rsw-th-prod">Producto</th>
                {diasActivos.map(d => (
                  <th key={d.key}>{d.label}</th>
                ))}
                <th>Total</th>
                <th>Proyectado</th>
                <th>Diferencia</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const diffFmt = formatAccounting(r.diferencia)
                const diffBg = getDiferenciaColor(r.diferencia, maxPosDiff)
                const totalFmt = formatAccounting(r.total)

                return (
                  <tr key={r.producto}>
                    <td className="rsw-td-prod" title={r.producto}>{r.producto}</td>
                    {diasActivos.map(d => {
                      const f = formatAccounting(r[d.key])
                      return (
                        <td key={d.key} className="rsw-td-money">
                          <span>{f.sign}</span>
                          <span>{f.amount}</span>
                        </td>
                      )
                    })}
                    <td className="rsw-td-money rsw-td-bold">
                      <span>{totalFmt.sign}</span>
                      <span>{totalFmt.amount}</span>
                    </td>
                    <td className="rsw-td-money rsw-td-proj">
                      <span>$</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        aria-label={`Proyectado para ${r.producto}`}
                        className="rsw-proj-input"
                        value={r.proyectado}
                        onChange={e => handleProyectadoChange(r.producto, e.target.value)}
                      />
                    </td>
                    <td className="rsw-td-money rsw-td-diff" style={{ backgroundColor: diffBg }}>
                      <span>{diffFmt.sign}</span>
                      <span>{diffFmt.amount}</span>
                    </td>
                  </tr>
                )
              })}

              {rows.length === 0 && (
                <tr>
                  <td colSpan={diasActivos.length + 4} className="rsw-empty">
                    No hay ventas registradas en esta semana. Cambia de semana o selecciona "Todo el catálogo".
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="rsw-total-row">
                <td className="rsw-td-prod">Total</td>
                {diasActivos.map(d => {
                  const f = formatAccounting(totales[d.key])
                  return (
                    <td key={d.key} className="rsw-td-money">
                      <span>{f.sign}</span>
                      <span>{f.amount}</span>
                    </td>
                  )
                })}
                <td className="rsw-td-money">
                  <span>{formatAccounting(totales.total).sign}</span>
                  <span>{formatAccounting(totales.total).amount}</span>
                </td>
                <td className="rsw-td-money">
                  <span>{formatAccounting(totales.proyectado).sign}</span>
                  <span>{formatAccounting(totales.proyectado).amount}</span>
                </td>
                <td
                  className="rsw-td-money rsw-total-diff"
                  style={{
                    backgroundColor: totales.diferencia >= 0 ? '#63be7b' : '#f8696b'
                  }}
                >
                  <span>{formatAccounting(totales.diferencia).sign}</span>
                  <span>{formatAccounting(totales.diferencia).amount}</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* GRÁFICO DE LÍNEAS: TOTAL VS PROYECTADO */}
        <div className="rsw-chart-card">
          <div className="rsw-chart-title">REPORTE SEMANAL DE VENTAS</div>
          <div className="rsw-chart-legend">
            <span className="rsw-legend-item">
              <span className="rsw-legend-line rsw-legend-green" />
              <span className="rsw-legend-diamond" />
              Total
            </span>
            <span className="rsw-legend-item">
              <span className="rsw-legend-line rsw-legend-blue" />
              <span className="rsw-legend-square" />
              Proyectado
            </span>
          </div>

          {chartItems.length === 0 ? (
            <div className="rsw-chart-empty">Sin datos para graficar en esta semana.</div>
          ) : (
            <div className="rsw-svg-wrap">
              <svg
                viewBox={`0 0 ${chartSvg.width} ${chartSvg.height}`}
                className="rsw-svg"
                role="img"
                aria-label="Gráfico comparativo Total vs Proyectado"
              >
                {/* Grid vertical por producto */}
                {chartItems.map((r, i) => {
                  const x = chartSvg.getX(i)
                  return (
                    <line
                      key={`vg-${r.producto}`}
                      x1={x}
                      y1={chartSvg.pad.top}
                      x2={x}
                      y2={chartSvg.pad.top + chartSvg.plotH}
                      stroke="#d9d9d9"
                      strokeWidth="1"
                    />
                  )
                })}

                {/* Eje Y y etiquetas */}
                {chartSvg.yTicks.map((t, idx) => {
                  const y = chartSvg.getY(t)
                  return (
                    <g key={`yt-${idx}`}>
                      <line
                        x1={chartSvg.pad.left}
                        y1={y}
                        x2={chartSvg.pad.left + chartSvg.plotW}
                        y2={y}
                        stroke={idx === 0 ? '#bfbfbf' : '#eeeeee'}
                        strokeWidth="1"
                      />
                      <text
                        x={chartSvg.pad.left - 8}
                        y={y + 4}
                        textAnchor="end"
                        fontSize="11"
                        fill="#595959"
                      >
                        {t === 0 ? '$-' : `$${t.toFixed(2)}`}
                      </text>
                    </g>
                  )
                })}

                {/* Línea Proyectado (Azul) */}
                {chartItems.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#5b9bd5"
                    strokeWidth="2.5"
                    points={chartSvg.projPoints}
                  />
                )}

                {/* Línea Total (Verde) */}
                {chartItems.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#70ad47"
                    strokeWidth="2.5"
                    points={chartSvg.totalPoints}
                  />
                )}

                {/* Marcadores y etiquetas X */}
                {chartItems.map((r, i) => {
                  const x = chartSvg.getX(i)
                  const yTotal = chartSvg.getY(r.total)
                  const yProj = chartSvg.getY(r.proyectado)
                  const shortName = r.producto.length > 10 ? r.producto.slice(0, 9) + '…' : r.producto
                  const isHovered = hoverIdx === i

                  return (
                    <g
                      key={`pt-${r.producto}`}
                      onMouseEnter={() => setHoverIdx(i)}
                      onMouseLeave={() => setHoverIdx(null)}
                      style={{ cursor: 'pointer' }}
                    >
                      {/* Área invisible para facilitar hover */}
                      <rect
                        x={x - 16}
                        y={chartSvg.pad.top}
                        width={32}
                        height={chartSvg.plotH}
                        fill="transparent"
                      />

                      {/* Cuadro Azul Proyectado */}
                      <rect
                        x={x - 4}
                        y={yProj - 4}
                        width={8}
                        height={8}
                        fill="#5b9bd5"
                        stroke="#ffffff"
                        strokeWidth="1"
                      />

                      {/* Rombo Verde Total */}
                      <polygon
                        points={`${x},${yTotal - 5.5} ${x + 5.5},${yTotal} ${x},${yTotal + 5.5} ${x - 5.5},${yTotal}`}
                        fill="#70ad47"
                        stroke="#ffffff"
                        strokeWidth="1"
                      />

                      {/* Etiqueta eje X */}
                      <text
                        x={x}
                        y={chartSvg.pad.top + chartSvg.plotH + 18}
                        textAnchor="middle"
                        fontSize="10.5"
                        fill={isHovered ? '#0f172a' : '#595959'}
                        fontWeight={isHovered ? '700' : '400'}
                      >
                        {shortName}
                      </text>
                    </g>
                  )
                })}
              </svg>

              {/* Tooltip flotante */}
              {hoverIdx !== null && chartItems[hoverIdx] && (
                <div className="rsw-tooltip">
                  <strong>{chartItems[hoverIdx].producto}</strong>
                  <div style={{ color: '#4d7c0f' }}>Total: ${chartItems[hoverIdx].total.toFixed(2)}</div>
                  <div style={{ color: '#2563eb' }}>Proyectado: ${chartItems[hoverIdx].proyectado.toFixed(2)}</div>
                  <div style={{ color: chartItems[hoverIdx].diferencia >= 0 ? '#15803d' : '#dc2626' }}>
                    Diferencia: {chartItems[hoverIdx].diferencia < 0 ? '-$' : '$'}{Math.abs(chartItems[hoverIdx].diferencia).toFixed(2)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
