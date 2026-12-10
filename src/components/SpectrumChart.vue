<script setup lang="ts">
import * as echarts from 'echarts'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { SpectrumBin } from '../types/signal'

const props = defineProps<{
  spectrum: SpectrumBin[]
  darkTheme: boolean
}>()

const containerRef = ref<HTMLDivElement | null>(null)
let chart: echarts.ECharts | null = null
let resizeObserver: ResizeObserver | null = null

function getCssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
}

function renderChart() {
  if (!chart) return
  const accent = getCssVar('--accent-primary', '#0f766e')
  const gridColor = getCssVar('--chart-grid', '#e2e8f0')
  const axisColor = getCssVar('--chart-axis', '#64748b')
  const surfaceColor = getCssVar('--bg-surface', '#ffffff')
  const textColor = getCssVar('--text-primary', '#0f172a')

  const data = props.spectrum.map((b) => [Number(b.frequency.toFixed(4)), Number(b.magnitude.toFixed(5))])

  chart.setOption(
    {
      animation: false,
      tooltip: {
        trigger: 'axis',
        backgroundColor: surfaceColor,
        borderColor: gridColor,
        textStyle: { color: textColor, fontSize: 12 },
      },
      grid: { top: 18, right: 20, bottom: 42, left: 58 },
      xAxis: {
        type: 'value',
        name: 'Frequency (Hz)',
        nameLocation: 'middle',
        nameGap: 24,
        axisLine: { lineStyle: { color: gridColor } },
        axisLabel: { color: axisColor, fontSize: 11 },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      yAxis: {
        type: 'value',
        name: 'Amplitude',
        axisLine: { show: false },
        axisLabel: { color: axisColor, fontSize: 11 },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      series: [
        {
          name: 'FFT 幅值谱',
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 1.6, color: accent },
          areaStyle: { color: accent, opacity: 0.14 },
          data,
        },
      ],
    },
    true,
  )
}

onMounted(() => {
  if (!containerRef.value) return
  chart = echarts.init(containerRef.value, undefined, { renderer: 'canvas' })
  renderChart()
  resizeObserver = new ResizeObserver(() => chart?.resize())
  resizeObserver.observe(containerRef.value)
})

watch(
  () => [props.spectrum, props.darkTheme],
  () => renderChart(),
)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  chart?.dispose()
})
</script>

<template>
  <div ref="containerRef" class="chart-box-sm" data-testid="spectrum-chart" />
</template>
