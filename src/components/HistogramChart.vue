<script setup lang="ts">
import * as echarts from 'echarts'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { HistogramBin } from '../types/signal'

const props = defineProps<{
  bins: HistogramBin[]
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
  const barColor = getCssVar('--chart-raw', '#0284c7')
  const gridColor = getCssVar('--chart-grid', '#e2e8f0')
  const axisColor = getCssVar('--chart-axis', '#64748b')
  const surfaceColor = getCssVar('--bg-surface', '#ffffff')
  const textColor = getCssVar('--text-primary', '#0f172a')

  chart.setOption(
    {
      animation: false,
      tooltip: {
        trigger: 'axis',
        backgroundColor: surfaceColor,
        borderColor: gridColor,
        textStyle: { color: textColor, fontSize: 12 },
      },
      grid: { top: 18, right: 20, bottom: 42, left: 54 },
      xAxis: {
        type: 'category',
        data: props.bins.map((b) => b.label),
        axisLine: { lineStyle: { color: gridColor } },
        axisLabel: { color: axisColor, fontSize: 10, rotate: 30 },
      },
      yAxis: {
        type: 'value',
        name: 'Count',
        axisLine: { show: false },
        axisLabel: { color: axisColor, fontSize: 11 },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      series: [
        {
          name: '频数分布',
          type: 'bar',
          barWidth: '84%',
          itemStyle: { color: barColor, borderRadius: [3, 3, 0, 0] },
          data: props.bins.map((b) => b.count),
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
  () => [props.bins, props.darkTheme],
  () => renderChart(),
)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  chart?.dispose()
})
</script>

<template>
  <div ref="containerRef" class="chart-box-sm" data-testid="histogram-chart" />
</template>
