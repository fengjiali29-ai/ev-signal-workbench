<script setup lang="ts">
import {
  Activity,
  Cpu,
  Download,
  Moon,
  Sun,
  Upload,
} from 'lucide-vue-next'
import { computed, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import HistogramChart from './components/HistogramChart.vue'
import SpectrumChart from './components/SpectrumChart.vue'
import TimeSeriesChart from './components/TimeSeriesChart.vue'
import { useSignalEngine } from './composables/useSignalEngine'
import { DATASET_PRESETS, generateSyntheticBenchmarkDataset } from './data/datasets'
import type { AnalysisConfig, AnalysisResult, DatasetPreset, ParsedDataset } from './types/signal'

const { isComputing, usingWorker, parseCsv, analyzeSignal } = useSignalEngine()

const darkTheme = ref(false)
const activePresetId = ref<string>(DATASET_PRESETS[0]!.id)
const activeTab = ref<'spectrum' | 'distribution' | 'qa'>('spectrum')
const isDragging = ref(false)
const errorMsg = ref<string | null>(null)
const renderLatencyMs = ref<number>(0)

const dataset = shallowRef<ParsedDataset | null>(null)
const analysis = shallowRef<AnalysisResult | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)

const config = reactive<AnalysisConfig>({
  channel: '',
  overlayChannel: '',
  enableLttb: true,
  lttbThreshold: 1500,
  smoothingWindow: 15,
  anomalyZThreshold: 3.2,
  sampleRateHz: 1,
})

const showSmoothed = computed(() => config.smoothingWindow > 1)
const overlayOptions = computed(() =>
  (dataset.value?.channels ?? []).filter((ch) => ch !== config.channel),
)

function toggleTheme() {
  darkTheme.value = !darkTheme.value
  document.documentElement.setAttribute('data-theme', darkTheme.value ? 'dark' : 'light')
}

async function runAnalysis() {
  if (!dataset.value || !config.channel) return
  const series = dataset.value.series[config.channel]
  if (!series) return
  const overlaySeries =
    config.overlayChannel && config.overlayChannel !== config.channel
      ? dataset.value.series[config.overlayChannel]
      : undefined
  try {
    errorMsg.value = null
    analysis.value = await analyzeSignal(
      dataset.value.xValues,
      series,
      { ...config },
      overlaySeries,
    )
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : String(err)
  }
}

async function loadPreset(preset: DatasetPreset) {
  activePresetId.value = preset.id
  errorMsg.value = null
  config.sampleRateHz = preset.sampleRateHz

  try {
    if (preset.source === 'synthetic') {
      const generated = generateSyntheticBenchmarkDataset(100_000, preset.sampleRateHz)
      dataset.value = generated
      config.channel = preset.defaultChannel ?? generated.channels[0] ?? ''
      config.overlayChannel = ''
      await runAnalysis()
      return
    }

    if (!preset.url) return
    const response = await fetch(preset.url)
    if (!response.ok) {
      throw new Error(`无法加载内置数据集 (${response.status})`)
    }
    const text = await response.text()
    const parsed = await parseCsv(text, preset.title)
    dataset.value = parsed
    config.channel =
      preset.defaultChannel && parsed.channels.includes(preset.defaultChannel)
        ? preset.defaultChannel
        : (parsed.channels[0] ?? '')
    config.overlayChannel =
      preset.defaultOverlay && parsed.channels.includes(preset.defaultOverlay)
        ? preset.defaultOverlay
        : ''
    await runAnalysis()
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '加载数据集失败'
  }
}

async function handleFile(file: File) {
  errorMsg.value = null
  try {
    const text = await file.text()
    const parsed = await parseCsv(text, file.name)
    activePresetId.value = 'custom-upload'
    dataset.value = parsed
    config.sampleRateHz = 1
    config.channel = parsed.channels[0] ?? ''
    config.overlayChannel = ''
    await runAnalysis()
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : 'CSV 解析失败'
  }
}

function onFileInputChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) {
    void handleFile(file)
  }
  input.value = ''
}

function onDrop(event: DragEvent) {
  isDragging.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) {
    void handleFile(file)
  }
}

function exportReport() {
  if (!dataset.value || !analysis.value) return
  const payload = {
    generatedAt: new Date().toISOString(),
    dataset: dataset.value.name,
    channel: analysis.value.channel,
    overlayChannel: analysis.value.overlayChannel || null,
    config: { ...config },
    performance: {
      originalPoints: analysis.value.originalCount,
      renderedPoints: analysis.value.renderedCount,
      compressionRatioPct: analysis.value.compressionRatio,
      workerProcessMs: analysis.value.processTimeMs,
      chartRenderMs: renderLatencyMs.value,
    },
    stats: analysis.value.stats,
    comparison: analysis.value.comparison,
    qualityAudit: dataset.value.quality,
    dominantFrequencies: analysis.value.dominantFrequencies,
    anomaliesTop20: analysis.value.anomalies.slice(0, 20),
  }

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `signal-audit-${Date.now()}.json`
  a.click()
  URL.revokeObjectURL(url)
}

watch(
  () => [
    config.channel,
    config.overlayChannel,
    config.enableLttb,
    config.lttbThreshold,
    config.smoothingWindow,
    config.anomalyZThreshold,
    config.sampleRateHz,
  ],
  () => {
    void runAnalysis()
  },
)

onMounted(() => {
  document.documentElement.setAttribute('data-theme', 'light')
  void loadPreset(DATASET_PRESETS[0]!)
})
</script>

<template>
  <div class="app-shell">
    <header class="topbar">
      <div class="brand">
        <div class="brand-mark" aria-hidden="true">
          <Activity :size="18" />
        </div>
        <div>
          <h1 class="brand-title">EV Signal Workbench</h1>
          <p class="brand-sub">动力电池健康（SOH）与高密度时序信号分析 / 数据质量审计工作台</p>
        </div>
      </div>

      <div class="topbar-actions">
        <span class="engine-badge mono" data-testid="worker-badge">
          <Cpu :size="14" />
          {{ usingWorker ? 'Web Worker Off-Thread' : 'Main Thread Fallback' }}
        </span>
        <button
          id="export-report-btn"
          type="button"
          class="btn"
          :disabled="!analysis"
          @click="exportReport"
        >
          <Download :size="15" />
          导出分析报告 JSON
        </button>
        <button
          id="theme-toggle-btn"
          type="button"
          class="btn"
          :aria-label="darkTheme ? '切换亮色主题' : '切换暗色主题'"
          @click="toggleTheme"
        >
          <Sun v-if="darkTheme" :size="15" />
          <Moon v-else :size="15" />
          {{ darkTheme ? '亮色' : '暗色' }}
        </button>
      </div>
    </header>

    <div class="workspace-grid">
      <aside class="sidebar" aria-label="控制面板">
        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">数据集来源</h2>
          </div>

          <div class="preset-list">
            <button
              v-for="preset in DATASET_PRESETS"
              :key="preset.id"
              :id="`preset-${preset.id}`"
              type="button"
              class="preset-btn"
              :class="{ active: activePresetId === preset.id }"
              @click="loadPreset(preset)"
            >
              <div class="preset-top">
                <span class="preset-name">{{ preset.title }}</span>
                <span class="preset-tag">{{ preset.tag }}</span>
              </div>
              <div class="preset-desc">{{ preset.subtitle }}</div>
            </button>
          </div>

          <div
            id="csv-dropzone"
            class="dropzone"
            :class="{ dragging: isDragging }"
            @click="fileInputRef?.click()"
            @dragover.prevent="isDragging = true"
            @dragleave.prevent="isDragging = false"
            @drop.prevent="onDrop"
          >
            <Upload :size="16" style="margin-bottom: 4px; color: var(--accent-primary)" />
            <div class="dropzone-title">拖拽或点击上传本地 CSV</div>
            <div class="dropzone-hint">自动识别 BOM / 缺失值 / 非单调异常并生成 QA 评分</div>
            <input
              id="csv-file-input"
              ref="fileInputRef"
              type="file"
              accept=".csv,text/csv"
              style="display: none"
              @change="onFileInputChange"
            />
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">渲染性能与 DSP 参数</h2>
          </div>

          <div class="control-group">
            <label for="channel-select" class="control-label">
              <span>主分析通道</span>
            </label>
            <select id="channel-select" v-model="config.channel" class="select-input">
              <option v-for="ch in dataset?.channels ?? []" :key="ch" :value="ch">
                {{ ch }}
              </option>
            </select>
          </div>

          <div v-if="overlayOptions.length > 0" class="control-group">
            <label for="overlay-select" class="control-label">
              <span>叠加对比通道 (双轴 / 误差评估)</span>
            </label>
            <select id="overlay-select" v-model="config.overlayChannel" class="select-input">
              <option value="">关闭叠加对比</option>
              <option v-for="ch in overlayOptions" :key="ch" :value="ch">
                {{ ch }}
              </option>
            </select>
          </div>

          <div class="control-group">
            <div class="toggle-row">
              <span class="control-label" style="margin: 0">LTTB 视觉保真降采样</span>
              <label class="switch">
                <input id="lttb-toggle" v-model="config.enableLttb" type="checkbox" />
                <span class="switch-track" />
              </label>
            </div>
          </div>

          <div v-if="config.enableLttb" class="control-group">
            <label for="lttb-threshold" class="control-label">
              <span>渲染点数预算</span>
              <span class="control-value">{{ config.lttbThreshold }} pts</span>
            </label>
            <input
              id="lttb-threshold"
              v-model.number="config.lttbThreshold"
              type="range"
              min="300"
              max="5000"
              step="100"
              class="range-input"
            />
          </div>

          <div class="control-group">
            <label for="smooth-window" class="control-label">
              <span>移动平均滤波窗口</span>
              <span class="control-value">
                {{ config.smoothingWindow === 1 ? '关闭' : `${config.smoothingWindow} 点` }}
              </span>
            </label>
            <input
              id="smooth-window"
              v-model.number="config.smoothingWindow"
              type="range"
              min="1"
              max="51"
              step="2"
              class="range-input"
            />
          </div>

          <div class="control-group">
            <label for="anomaly-threshold" class="control-label">
              <span>异常检测阈值 (Z-Score)</span>
              <span class="control-value">{{ config.anomalyZThreshold.toFixed(1) }} σ</span>
            </label>
            <input
              id="anomaly-threshold"
              v-model.number="config.anomalyZThreshold"
              type="range"
              min="2.0"
              max="5.0"
              step="0.2"
              class="range-input"
            />
          </div>

          <div class="control-group">
            <label for="sample-rate" class="control-label">
              <span>采样频率 Fs (用于 FFT)</span>
              <span class="control-value">{{ config.sampleRateHz }} Hz</span>
            </label>
            <input
              id="sample-rate"
              v-model.number="config.sampleRateHz"
              type="number"
              min="0.1"
              max="10000"
              step="1"
              class="select-input mono"
            />
          </div>
        </section>
      </aside>

      <main class="main-content">
        <div v-if="errorMsg" class="error-banner" role="alert" data-testid="error-banner">
          <span>{{ errorMsg }}</span>
          <button type="button" class="btn" @click="errorMsg = null">关闭</button>
        </div>

        <section class="kpi-grid" aria-label="核心指标">
          <div class="kpi-card">
            <div class="kpi-label">采样规模 / 降采样渲染</div>
            <div class="kpi-value mono" data-testid="kpi-points">
              {{ analysis ? analysis.renderedCount.toLocaleString() : '—' }}
            </div>
            <div class="kpi-sub mono">
              原始 {{ analysis ? analysis.originalCount.toLocaleString() : 0 }} 点
              <template v-if="analysis && analysis.compressionRatio > 0">
                (压缩 {{ analysis.compressionRatio }}%)
              </template>
            </div>
          </div>

          <div class="kpi-card">
            <div class="kpi-label">Worker 计算 / 图表渲染</div>
            <div class="kpi-value mono" data-testid="kpi-latency">
              {{ analysis ? `${analysis.processTimeMs} ms` : '—' }}
            </div>
            <div class="kpi-sub mono">Canvas 渲染 {{ renderLatencyMs }} ms</div>
          </div>

          <div class="kpi-card">
            <div class="kpi-label">均值 ± 标准差</div>
            <div class="kpi-value mono">
              {{ analysis ? analysis.stats.mean.toFixed(3) : '—' }}
            </div>
            <div class="kpi-sub mono">
              σ = {{ analysis ? analysis.stats.std.toFixed(4) : '0' }} · RMS
              {{ analysis ? analysis.stats.rms.toFixed(3) : '0' }}
            </div>
          </div>

          <div class="kpi-card">
            <div class="kpi-label">异常毛刺检测</div>
            <div class="kpi-value mono" data-testid="kpi-anomalies">
              {{ analysis ? analysis.anomalies.length : 0 }}
            </div>
            <div class="kpi-sub">残差 |Z| ≥ {{ config.anomalyZThreshold.toFixed(1) }}σ</div>
          </div>

          <div class="kpi-card">
            <div class="kpi-label">数据质量审计 (QA)</div>
            <div class="kpi-value mono" style="display: flex; align-items: center; gap: 8px">
              <span data-testid="kpi-qa-score">{{ dataset ? dataset.quality.score : '—' }}</span>
              <span
                v-if="dataset"
                class="status-pill"
                :class="`status-${dataset.quality.status}`"
                data-testid="kpi-qa-status"
              >
                {{ dataset.quality.status }}
              </span>
            </div>
            <div class="kpi-sub">
              有效行 {{ dataset ? dataset.quality.validRows.toLocaleString() : 0 }} /
              {{ dataset ? dataset.quality.totalRows.toLocaleString() : 0 }}
            </div>
          </div>
        </section>

        <section class="chart-panel">
          <div class="chart-head">
            <div>
              <h2 class="chart-title">
                {{ dataset?.name || '正在加载波形...' }} — {{ config.channel }}
                <template v-if="config.overlayChannel"> vs {{ config.overlayChannel }}</template>
              </h2>
              <div class="chart-meta">
                支持鼠标滚轮缩放与底部滑块拖拽 ·
                {{ isComputing ? '正在后台计算...' : '实时交互就绪' }}
              </div>
            </div>
            <div class="legend-inline">
              <span>
                <span class="legend-dot" style="background: var(--chart-raw)" />{{ config.channel || '原始采样' }}
              </span>
              <span v-if="showSmoothed">
                <span class="legend-dot" style="background: var(--chart-smooth)" />平滑滤波
              </span>
              <span v-if="config.overlayChannel">
                <span class="legend-dot" style="background: var(--chart-overlay)" />{{ config.overlayChannel }}
              </span>
              <span>
                <span class="legend-dot" style="background: var(--chart-anomaly)" />异常点
              </span>
            </div>
          </div>

          <div v-if="analysis?.comparison && config.overlayChannel" class="comparison-strip mono" data-testid="comparison-strip">
            <span><strong>双通道比对</strong> ({{ config.channel }} vs {{ config.overlayChannel }})</span>
            <span>MAE: <strong>{{ analysis.comparison.mae.toFixed(5) }}</strong></span>
            <span>RMSE: <strong>{{ analysis.comparison.rmse.toFixed(5) }}</strong></span>
            <span>Max Err: <strong>{{ analysis.comparison.maxAbsError.toFixed(5) }}</strong></span>
            <span>R²: <strong>{{ analysis.comparison.r2.toFixed(4) }}</strong></span>
          </div>

          <TimeSeriesChart
            v-if="analysis"
            :raw-points="analysis.rawPoints"
            :smoothed-points="analysis.smoothedPoints"
            :overlay-points="analysis.overlayPoints"
            :overlay-name="config.overlayChannel"
            :anomalies="analysis.anomalies"
            :x-label="dataset?.xLabel || 'Sample'"
            :channel-name="config.channel"
            :show-smoothed="showSmoothed"
            :dark-theme="darkTheme"
            @rendered="renderLatencyMs = $event"
          />
        </section>

        <section class="chart-panel">
          <div class="tabs-bar" role="tablist">
            <button
              id="tab-spectrum"
              type="button"
              role="tab"
              class="tab-btn"
              :class="{ active: activeTab === 'spectrum' }"
              :aria-selected="activeTab === 'spectrum'"
              @click="activeTab = 'spectrum'"
            >
              FFT 频谱分析
            </button>
            <button
              id="tab-distribution"
              type="button"
              role="tab"
              class="tab-btn"
              :class="{ active: activeTab === 'distribution' }"
              :aria-selected="activeTab === 'distribution'"
              @click="activeTab = 'distribution'"
            >
              统计分布直方图
            </button>
            <button
              id="tab-qa"
              type="button"
              role="tab"
              class="tab-btn"
              :class="{ active: activeTab === 'qa' }"
              :aria-selected="activeTab === 'qa'"
              @click="activeTab = 'qa'"
            >
              数据质量与异常审计 ({{ (dataset?.quality.issues.length ?? 0) + (analysis?.anomalies.length ?? 0) }})
            </button>
          </div>

          <div v-if="activeTab === 'spectrum' && analysis" class="split-grid">
            <SpectrumChart :spectrum="analysis.spectrum" :dark-theme="darkTheme" />
            <div>
              <h3 class="panel-title" style="margin-bottom: 10px">主频分量 TOP 5 (Hann 窗 FFT)</h3>
              <div class="table-scroll">
                <table class="data-table mono">
                  <thead>
                    <tr>
                      <th>排名</th>
                      <th>频率 (Hz)</th>
                      <th>幅值</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(peak, idx) in analysis.dominantFrequencies" :key="idx">
                      <td>#{{ idx + 1 }}</td>
                      <td>{{ peak.frequency.toFixed(4) }}</td>
                      <td>{{ peak.magnitude.toFixed(5) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div v-if="activeTab === 'distribution' && analysis" class="split-grid">
            <HistogramChart :bins="analysis.histogram" :dark-theme="darkTheme" />
            <div>
              <h3 class="panel-title" style="margin-bottom: 10px">描述性统计摘要</h3>
              <div class="table-scroll">
                <table class="data-table mono">
                  <tbody>
                    <tr>
                      <th>最小值 (Min)</th>
                      <td>{{ analysis.stats.min.toFixed(4) }}</td>
                    </tr>
                    <tr>
                      <th>中位数 (P50)</th>
                      <td>{{ analysis.stats.median.toFixed(4) }}</td>
                    </tr>
                    <tr>
                      <th>95 分位 (P95)</th>
                      <td>{{ analysis.stats.p95.toFixed(4) }}</td>
                    </tr>
                    <tr>
                      <th>99 分位 (P99)</th>
                      <td>{{ analysis.stats.p99.toFixed(4) }}</td>
                    </tr>
                    <tr>
                      <th>最大值 (Max)</th>
                      <td>{{ analysis.stats.max.toFixed(4) }}</td>
                    </tr>
                    <tr>
                      <th>有效值 (RMS)</th>
                      <td>{{ analysis.stats.rms.toFixed(4) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div v-if="activeTab === 'qa' && dataset && analysis" class="split-grid" data-testid="qa-panel">
            <div>
              <h3 class="panel-title" style="margin-bottom: 10px">文件完整性与 Schema 审计</h3>
              <div v-if="dataset.quality.issues.length === 0" class="empty-ok">
                未发现缺失值、列截断或横轴乱序，数据完整性检测通过 (100/100)。
              </div>
              <div v-else class="issue-list">
                <div v-for="issue in dataset.quality.issues" :key="issue.id" class="issue-item">
                  <span
                    class="status-pill"
                    :class="
                      issue.severity === 'error'
                        ? 'status-FAIL'
                        : issue.severity === 'warning'
                          ? 'status-WARN'
                          : 'status-PASS'
                    "
                    style="margin-right: 8px"
                  >
                    {{ issue.severity.toUpperCase() }}
                  </span>
                  <span>{{ issue.message }}</span>
                </div>
              </div>
            </div>

            <div>
              <h3 class="panel-title" style="margin-bottom: 10px">
                异常采样点清单 (Top {{ Math.min(20, analysis.anomalies.length) }})
              </h3>
              <div v-if="analysis.anomalies.length === 0" class="empty-ok">
                当前阈值 ({{ config.anomalyZThreshold.toFixed(1) }}σ) 下未检测到异常毛刺。
              </div>
              <div v-else class="table-scroll">
                <table class="data-table mono">
                  <thead>
                    <tr>
                      <th>Index</th>
                      <th>{{ dataset.xLabel }}</th>
                      <th>数值</th>
                      <th>|Z-Score|</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="item in analysis.anomalies.slice(0, 20)" :key="item.index">
                      <td>#{{ item.index }}</td>
                      <td>{{ item.x.toFixed(2) }}</td>
                      <td>{{ item.y.toFixed(4) }}</td>
                      <td>{{ item.zScore.toFixed(2) }}σ</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  </div>
</template>
