import type { DatasetPreset, ParsedDataset } from '../types/signal'

export const DATASET_PRESETS: DatasetPreset[] = [
  {
    id: 'ev-charge-waveform',
    title: 'EV 实车充放电高频波形 (30K+ 点)',
    subtitle: '真实动力电池充放电电流 / 端电压时序波形，适合测试 LTTB 降采样与滤波效果',
    tag: 'Real EV Data',
    sampleRateHz: 1,
    xUnit: 'Sample (1 Hz)',
    source: 'csv',
    url: './samples/ev-charge-waveform.csv',
    defaultChannel: 'Voltage',
    defaultOverlay: 'Current',
  },
  {
    id: 'ev-soh-mileage',
    title: 'EV 里程 - SOH 电池衰减轨迹',
    subtitle: '新能源实车全生命周期里程与电池健康度（SOH）退化监测序列',
    tag: 'SOH Degradation',
    sampleRateHz: 1,
    xUnit: 'Mileage (km)',
    source: 'csv',
    url: './samples/ev-soh-mileage.csv',
    defaultChannel: 'SOH',
  },
  {
    id: 'ev-soh-eval',
    title: '多模态 SOH 预测误差评估集',
    subtitle: '真实标签 SOH Labels 与模型估计值 Estimations 双通道对比（实时 MAE / RMSE / R²）',
    tag: 'Model Eval',
    sampleRateHz: 1,
    xUnit: 'Sample Index',
    source: 'csv',
    url: './samples/ev-soh-eval.csv',
    defaultChannel: 'SOH labels',
    defaultOverlay: 'SOH estimations',
  },
  {
    id: 'synthetic-100k',
    title: '100,000 点高频传感压测信号（含异常注入）',
    subtitle: '合成 100 Hz 电池工况复合谐波（2.5Hz + 11Hz + 24Hz）与 8 处突发毛刺，检验前端渲染与 FFT 精度',
    tag: '100K Benchmark',
    sampleRateHz: 100,
    xUnit: 'Time (s)',
    source: 'synthetic',
    defaultChannel: 'Pack Voltage (V)',
  },
]

/**
 * Generates a deterministic 100,000-point synthetic EV pack sensor waveform
 * with known harmonic frequencies (2.5 Hz, 11 Hz, 24 Hz) and injected voltage/current spikes
 * for frontend rendering stress testing and FFT/anomaly verification.
 */
export function generateSyntheticBenchmarkDataset(pointCount = 100_000, sampleRateHz = 100): ParsedDataset {
  const xValues = new Array<number>(pointCount)
  const voltage = new Array<number>(pointCount)
  const current = new Array<number>(pointCount)

  // Deterministic pseudo-random helper (LCG)
  let seed = 20260414
  const nextRand = () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 4294967296 - 0.5
  }

  const spikeIndices = new Set([8200, 19500, 31400, 44800, 57200, 68900, 81300, 92600])

  for (let i = 0; i < pointCount; i++) {
    const t = i / sampleRateHz
    xValues[i] = Number(t.toFixed(3))

    const slowDrift = 382 - 14 * (i / pointCount)
    const harmonic =
      2.6 * Math.sin(2 * Math.PI * 2.5 * t) +
      1.35 * Math.sin(2 * Math.PI * 11 * t) +
      0.75 * Math.sin(2 * Math.PI * 24 * t)
    const noise = nextRand() * 0.65
    const spike = spikeIndices.has(i) ? (i % 2 === 0 ? 11.8 : -10.5) : 0

    voltage[i] = Number((slowDrift + harmonic + noise + spike).toFixed(4))
    current[i] = Number(
      (
        45 +
        28 * Math.sin(2 * Math.PI * 0.4 * t) +
        9 * Math.sin(2 * Math.PI * 6 * t) +
        nextRand() * 2.2 +
        (spike !== 0 ? spike * 4.2 : 0)
      ).toFixed(4),
    )
  }

  return {
    name: '100K High-Density Benchmark (100 Hz)',
    xLabel: 'Time (s)',
    channels: ['Pack Voltage (V)', 'Bus Current (A)'],
    xValues,
    series: {
      'Pack Voltage (V)': voltage,
      'Bus Current (A)': current,
    },
    quality: {
      score: 100,
      status: 'PASS',
      totalRows: pointCount,
      validRows: pointCount,
      missingCells: 0,
      malformedRows: 0,
      nonMonotonicCount: 0,
      issues: [],
    },
  }
}
