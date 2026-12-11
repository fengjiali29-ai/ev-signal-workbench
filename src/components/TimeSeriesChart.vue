<script setup lang="ts">
import * as echarts from 'echarts'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { AnomalyPoint, Point2D } from '../types/signal'

const props = defineProps<{
  rawPoints: Point2D[]
  smoothedPoints: Point2D[]
  overlayPoints: Point2D[]
  overlayName?: string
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
  const overlayColor = getCssVar('--chart-overlay', '#d97706')
  const anomalyColor = getCssVar('--chart-anomaly', '#dc2626')
  const gridColor = getCssVar('--chart-grid', '#e2e8f0')
  const axisColor = getCssVar('--chart-axis', '#64748b')
  const surfaceColor = getCssVar('--bg-surface', '#ffffff')
  const textColor = getCssVar('--text-primary', '#0f172a')

  const rawData = props.rawPoints.map((p) => [p.x, p.y])
  const smoothData = props.showSmoothed ? props.smoothedPoints.map((p) => [p.x, p.y]) : []
  const overlayData = props.overlayPoints.map((p) => [p.x, p.y])
  const hasOverlay = Boolean(props.overlayName && overlayData.length > 0)
  const anomalyData = props.anomalies.map((a) => [a.x, a.y, a.zScore])

  // Decide whether overlay shares the same Y scale (e.g. SOH labels vs SOH estimations)
  let useDualYAxis = false
  if (hasOverlay && props.rawPoints.length > 0) {
    const pMin = Math.min(...props.rawPoints.map((p) => p.y))
    const pMax = Math.max(...props.rawPoints.map((p) => p.y))
    const oMin = Math.min(...props.overlayPoints.map((p) => p.y))
    const oMax = Math.max(...props.overlayPoints.map((p) => p.y))
    const pSpan = Math.max(1e-6, pMax - pMin)
    const oSpan = Math.max(1e-6, oMax - oMin)
    const ratio = Math.max(pSpan / oSpan, oSpan / pSpan)
    const disjoint = oMax < pMin || oMin > pMax
    useDualYAxis = ratio > 3 || disjoint
  }

  const yAxes: echarts.YAXisComponentOption[] = [
    {
      type: 'value',
      name: props.channelName,
      nameTextStyle: { color: axisColor, fontSize: 11 },
      scale: true,
      axisLine: { show: false },
      axisLabel: { color: axisColor, fontSize: 11 },
      splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
    },
  ]

  if (hasOverlay && useDualYAxis) {
    yAxes.push({
      type: 'value',
      name: props.overlayName,
      nameTextStyle: { color: overlayColor, fontSize: 11 },
      scale: true,
      axisLine: { show: false },
      axisLabel: { color: overlayColor, fontSize: 11 },
      splitLine: { show: false },
    })
  }

  const seriesList: echarts.SeriesOption[] = [
    {
      name: props.channelName || '原始采样',
      type: 'line',
      yAxisIndex: 0,
      showSymbol: false,
      lineStyle: {
        width: props.showSmoothed ? 1.2 : 1.7,
        color: rawColor,
        opacity: props.showSmoothed ? 0.55 : 0.92,
      },
      data: rawData,
    },
  ]

  if (props.showSmoothed) {
    seriesList.push({
      name: '滤波平滑',
      type: 'line',
      yAxisIndex: 0,
      showSymbol: false,
      lineStyle: { width: 2.1, color: smoothColor },
      data: smoothData,
    })
  }

  if (hasOverlay) {
    seriesList.push({
      name: props.overlayName!,
      type: 'line',
      yAxisIndex: useDualYAxis ? 1 : 0,
      showSymbol: false,
      lineStyle: { width: 1.7, color: overlayColor, type: useDualYAxis ? 'solid' : 'dashed' },
      data: overlayData,
    })
  }

  seriesList.push({
    name: '异常毛刺',
    type: 'scatter',
    yAxisIndex: 0,
    symbolSize: 7,
    itemStyle: { color: anomalyColor },
    data: anomalyData,
    z: 5,
  })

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
      top: 30,
      right: hasOverlay && useDualYAxis ? 62 : 22,
      bottom: 76,
      left: 60,
    },
    xAxis: {
      type: 'value',
      name: props.xLabel,
      nameLocation: 'middle',
      nameGap: 22,
      nameTextStyle: { color: axisColor, fontSize: 11 },
      scale: true,
      axisLine: { lineStyle: { color: gridColor } },
      axisLabel: { color: axisColor, fontSize: 11 },
      splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
    },
    yAxis: yAxes,
    dataZoom: [
      { type: 'inside', xAxisIndex: 0 },
      {
        type: 'slider',
        xAxisIndex: 0,
        height: 18,
        bottom: 6,
        borderColor: gridColor,
      },
    ],
    series: seriesList,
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
    props.overlayPoints,
    props.overlayName,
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
