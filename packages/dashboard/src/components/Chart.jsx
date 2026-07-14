import { useEffect, useRef } from 'react'
import * as echarts from 'echarts'

export default function Chart({ option, height = 420, exportName = 'chart' }) {
  const ref = useRef(null)
  const chartRef = useRef(null)

  useEffect(() => {
    const chart = echarts.init(ref.current)
    chartRef.current = chart
    const onResize = () => chart.resize()
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      chart.dispose()
    }
  }, [])

  useEffect(() => {
    chartRef.current?.setOption(option, true)
  }, [option])

  const exportPng = () => {
    const url = chartRef.current.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#0d1117' })
    const a = document.createElement('a')
    a.href = url
    a.download = `${exportName}.png`
    a.click()
  }

  return (
    <figure className="chart">
      <button className="export" onClick={exportPng} title="Download this chart as PNG">
        Export PNG
      </button>
      <div ref={ref} style={{ height }} />
    </figure>
  )
}
