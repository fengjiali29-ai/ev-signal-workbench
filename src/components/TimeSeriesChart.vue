<script setup lang="ts">
import * as echarts from 'echarts'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { AnomalyPoint, Point2D } from '../types/signal'

const props = defineProps<{
  rawPoints: Point2D[]
  smoothedPoints: Point2D[]
  anomalies: AnomalyPoint[]
  xLabel: string
  channelName: string
  showSmoothed: boolean
  darkTheme: boolean
}>()

const emit = defineEmits<{
  rendered: [durationMs: number]
}>()

const containerRef = ref<HTMLDivElement | null>(null)
let chart: echarts.ECharts | null = null
let resizeObserver: ResizeObserver | null = null

function getCssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return val || fallback
}

function renderChart() {
  if (!chart) return
  const t0 = performance.now()

  const rawColor = getCssVar('--chart-raw', '#0284c7')
  const smoothColor = getCssVar('--chart-smooth', '#0f766e')
  const anomalyColor = getCssVar('--chart-anomaly', '#dc2626')
  const gridColor = getCssVar('--chart-grid', '#e2e8f0')
  const axisColor = getCssVar('--chart-axis', '#64748b')
  const surfaceColor = getCssVar('--bg-surface', '#ffffff')
  const textColor = getCssVar('--text-primary', '#0f172a')

  const rawData = props.rawPoints.map((p) => [p.x, p.y])
  const smoothData = props.showSmoothed ? props.smoothedPoints.map((p) => [p.x, p.y]) : []
  const anomalyData = props.anomalies.map((a) => [a.x, a.y, a.zScore])

  const option: echarts.EChartsOption = {
    animation: false,
    tooltip: {
      trigger: 'axis',
      backgroundColor: surfaceColor,
      borderColor: gridColor,
      textStyle: { color: textColor, fontSize: 12 },
      axisPointer: { type: 'cross' },
    },
    grid: {
      top: 18,
      right: 24,
      bottom: 62,
      left: 62,
    },
    xAxis: {
      type: 'value',
      name: props.xLabel,
      nameLocation: 'middle',
      nameGap: 26,
      scale: true,
      axisLine: { lineStyle: { color: gridColor } },
      axisLabel: { color: axisColor, fontSize: 11 },
      splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
    },
    yAxis: {
      type: 'value',
      name: props.channelName,
      scale: true,
      axisLine: { show: false },
      axisLabel: { color: axisColor, fontSize: 11 },
      splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
    },
    dataZoom: [
      { type: 'inside', xAxisIndex: 0 },
      {
        type: 'slider',
        xAxisIndex: 0,
        height: 20,
        bottom: 8,
        borderColor: gridColor,
      },
    ],
    series: [
      {
        name: '原始采样',
        type: 'line',
        showSymbol: false,
        lineStyle: {
          width: props.showSmoothed ? 1.2 : 1.7,
          color: rawColor,
          opacity: props.showSmoothed ? 0.55 : 0.92,
        },
        data: rawData,
      },
      ...(props.showSmoothed
        ? [
            {
              name: '滤波平滑',
              type: 'line' as const,
              showSymbol: false,
              lineStyle: { width: 2.2, color: smoothColor },
              data: smoothData,
            },
          ]
        : []),
      {
        name: '异常毛刺',
        type: 'scatter',
        symbolSize: 7,
        itemStyle: { color: anomalyColor },
        data: anomalyData,
        z: 5,
      },
    ],
  }

  chart.setOption(option, true)
  emit('rendered', Number((performance.now() - t0).toFixed(2)))
}

onMounted(() => {
  if (!containerRef.value) return
  chart = echarts.init(containerRef.value, undefined, { renderer: 'canvas' })
  renderChart()
  resizeObserver = new ResizeObserver(() => chart?.resize())
  resizeObserver.observe(containerRef.value)
})

watch(
  () => [
    props.rawPoints,
    props.smoothedPoints,
    props.anomalies,
    props.showSmoothed,
    props.darkTheme,
    props.channelName,
  ],
  () => {
    renderChart()
  },
)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  chart?.dispose()
})
</script>

<template>
  <div ref="containerRef" class="chart-box" data-testid="timeseries-chart" />
</template>
