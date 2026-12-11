import type {
  AnalysisConfig,
  AnalysisResult,
  AnomalyPoint,
  ComparisonMetrics,
  DescriptiveStats,
  HistogramBin,
  Point2D,
  SpectrumBin,
} from '../types/signal'
import { downsampleLTTB } from './lttb'

/**
 * Centered moving average filter for time-series smoothing.
 * Runs in O(N) using a sliding sum window.
 */
export function movingAverage(values: number[], windowSize: number): number[] {
  const n = values.length
  if (n === 0) return []
  const w = Math.max(1, Math.floor(windowSize))
  if (w === 1) return values.slice()

  const half = Math.floor(w / 2)
  const output = new Array<number>(n)
  const prefix = new Float64Array(n + 1)

  for (let i = 0; i < n; i++) {
    prefix[i + 1] = prefix[i]! + values[i]!
  }

  for (let i = 0; i < n; i++) {
    const start = Math.max(0, i - half)
    const end = Math.min(n - 1, i + half)
    output[i] = (prefix[end + 1]! - prefix[start]!) / (end - start + 1)
  }

  return output
}

/**
 * Computes descriptive statistics including percentiles and RMS.
 */
export function computeStats(values: number[]): DescriptiveStats {
  const n = values.length
  if (n === 0) {
    return { count: 0, mean: 0, std: 0, min: 0, max: 0, median: 0, p95: 0, p99: 0, rms: 0 }
  }

  let sum = 0
  let sumSq = 0
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY

  for (let i = 0; i < n; i++) {
    const v = values[i]!
    sum += v
    sumSq += v * v
    if (v < min) min = v
    if (v > max) max = v
  }

  const mean = sum / n
  let varianceSum = 0
  for (let i = 0; i < n; i++) {
    const d = values[i]! - mean
    varianceSum += d * d
  }
  const std = Math.sqrt(varianceSum / n)
  const rms = Math.sqrt(sumSq / n)

  const sorted = values.slice().sort((a, b) => a - b)
  const percentile = (p: number) => {
    const idx = Math.min(n - 1, Math.max(0, Math.floor(p * (n - 1))))
    return sorted[idx]!
  }

  return {
    count: n,
    mean,
    std,
    min,
    max,
    median: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    rms,
  }
}

/**
 * Local residual Z-score anomaly detector.
 * Detects abrupt spikes/dropouts against the smoothed baseline (or global mean when window=1).
 */
export function detectAnomalies(
  xValues: number[],
  rawValues: number[],
  baselineValues: number[],
  zThreshold: number,
  maxMarkers = 120,
): AnomalyPoint[] {
  const n = rawValues.length
  if (n < 5) return []

  const residuals = new Float64Array(n)
  let sum = 0
  for (let i = 0; i < n; i++) {
    const r = rawValues[i]! - baselineValues[i]!
    residuals[i] = r
    sum += r
  }
  const mean = sum / n

  let sqSum = 0
  for (let i = 0; i < n; i++) {
    const d = residuals[i]! - mean
    sqSum += d * d
  }
  const std = Math.sqrt(sqSum / n)

  // If baseline equals raw (window=1), fallback to global Z-score on rawValues
  if (std < 1e-12) {
    const rawStats = computeStats(rawValues)
    if (rawStats.std < 1e-12) return []
    const anomalies: AnomalyPoint[] = []
    for (let i = 0; i < n; i++) {
      const z = Math.abs((rawValues[i]! - rawStats.mean) / rawStats.std)
      if (z >= zThreshold) {
        anomalies.push({
          index: i,
          x: xValues[i]!,
          y: rawValues[i]!,
          zScore: z,
          severity: z >= zThreshold + 1.2 ? 'critical' : 'warning',
        })
      }
    }
    return anomalies.sort((a, b) => b.zScore - a.zScore).slice(0, maxMarkers)
  }

  const anomalies: AnomalyPoint[] = []
  for (let i = 0; i < n; i++) {
    const z = Math.abs((residuals[i]! - mean) / std)
    if (z >= zThreshold) {
      anomalies.push({
        index: i,
        x: xValues[i]!,
        y: rawValues[i]!,
        zScore: z,
        severity: z >= zThreshold + 1.2 ? 'critical' : 'warning',
      })
    }
  }

  return anomalies.sort((a, b) => b.zScore - a.zScore).slice(0, maxMarkers)
}

/**
 * Iterative Radix-2 Cooley-Tukey FFT magnitude spectrum with Hann windowing.
 * Removes DC offset and returns single-sided amplitude spectrum.
 */
export function computeFFTSpectrum(values: number[], sampleRateHz = 1, maxPoints = 4096): SpectrumBin[] {
  const nRaw = values.length
  if (nRaw < 8) return []

  // Choose largest power of 2 <= min(nRaw, maxPoints)
  let fftSize = 1
  const limit = Math.min(nRaw, maxPoints)
  while (fftSize * 2 <= limit) {
    fftSize *= 2
  }
  if (fftSize < 8) return []

  // Extract evenly spaced slice if longer than fftSize, remove DC mean, apply Hann window
  const re = new Float64Array(fftSize)
  const im = new Float64Array(fftSize)

  let mean = 0
  for (let i = 0; i < fftSize; i++) {
    mean += values[i]!
  }
  mean /= fftSize

  for (let i = 0; i < fftSize; i++) {
    const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)))
    re[i] = (values[i]! - mean) * hann
  }

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < fftSize; i++) {
    let bit = fftSize >> 1
    for (; j & bit; bit >>= 1) {
      j ^= bit
    }
    j ^= bit
    if (i < j) {
      const tmpRe = re[i]!
      re[i] = re[j]!
      re[j] = tmpRe
    }
  }

  // Cooley-Tukey butterfly stages
  for (let len = 2; len <= fftSize; len <<= 1) {
    const ang = (-2 * Math.PI) / len
    const wLenRe = Math.cos(ang)
    const wLenIm = Math.sin(ang)

    for (let i = 0; i < fftSize; i += len) {
      let wRe = 1
      let wIm = 0
      const halfLen = len >> 1
      for (let j = 0; j < halfLen; j++) {
        const uRe = re[i + j]!
        const uIm = im[i + j]!
        const vRe = re[i + j + halfLen]! * wRe - im[i + j + halfLen]! * wIm
        const vIm = re[i + j + halfLen]! * wIm + im[i + j + halfLen]! * wRe

        re[i + j] = uRe + vRe
        im[i + j] = uIm + vIm
        re[i + j + halfLen] = uRe - vRe
        im[i + j + halfLen] = uIm - vIm

        const nextWRe = wRe * wLenRe - wIm * wLenIm
        wIm = wRe * wLenIm + wIm * wLenRe
        wRe = nextWRe
      }
    }
  }

  const halfBins = fftSize / 2
  const spectrum: SpectrumBin[] = []
  const scale = 2 / fftSize

  // Skip DC bin (k = 0)
  for (let k = 1; k < halfBins; k++) {
    const mag = Math.hypot(re[k]!, im[k]!) * scale
    const freq = (k * sampleRateHz) / fftSize
    spectrum.push({ frequency: freq, magnitude: mag })
  }

  return spectrum
}

/**
 * Builds an equal-width histogram for distribution visualization.
 */
export function computeHistogram(values: number[], binsCount = 24): HistogramBin[] {
  if (values.length === 0) return []
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const v of values) {
    if (v < min) min = v
    if (v > max) max = v
  }
  if (max - min < 1e-12) {
    return [{ label: min.toFixed(3), min, max, count: values.length }]
  }

  const width = (max - min) / binsCount
  const counts = new Array<number>(binsCount).fill(0)

  for (const v of values) {
    const idx = Math.min(binsCount - 1, Math.floor((v - min) / width))
    counts[idx] = counts[idx]! + 1
  }

  return counts.map((count, i) => {
    const bMin = min + i * width
    const bMax = bMin + width
    return {
      label: `${bMin.toFixed(2)}`,
      min: bMin,
      max: bMax,
      count,
    }
  })
}

/**
 * Computes regression error metrics (MAE, RMSE, Max Error, R²) between two aligned channels.
 */
export function computeComparisonMetrics(
  primary: number[],
  secondary: number[],
): ComparisonMetrics | null {
  const n = Math.min(primary.length, secondary.length)
  if (n === 0) return null

  let sumAbs = 0
  let sumSq = 0
  let maxAbs = 0
  let meanY = 0
  let valid = 0

  for (let i = 0; i < n; i++) {
    const a = primary[i]
    const b = secondary[i]
    if (a !== undefined && b !== undefined && Number.isFinite(a) && Number.isFinite(b)) {
      meanY += a
      valid++
    }
  }
  if (valid === 0) return null
  meanY /= valid

  let ssTot = 0
  for (let i = 0; i < n; i++) {
    const a = primary[i]
    const b = secondary[i]
    if (a !== undefined && b !== undefined && Number.isFinite(a) && Number.isFinite(b)) {
      const diff = Math.abs(a - b)
      sumAbs += diff
      sumSq += diff * diff
      if (diff > maxAbs) maxAbs = diff
      const dy = a - meanY
      ssTot += dy * dy
    }
  }

  const mae = sumAbs / valid
  const rmse = Math.sqrt(sumSq / valid)
  const r2 = ssTot > 1e-12 ? 1 - sumSq / ssTot : 0

  return { mae, rmse, maxAbsError: maxAbs, r2 }
}

/**
 * Full end-to-end DSP analysis pipeline.
 * Runs identically in Web Worker and directly in unit tests.
 */
export function runSignalPipeline(
  xValues: number[],
  rawSeries: number[],
  config: AnalysisConfig,
  overlaySeries?: number[],
): AnalysisResult {
  const t0 = performance.now()

  const validX: number[] = []
  const validY: number[] = []
  const validOverlayFull: Point2D[] = []
  const alignedPrimary: number[] = []
  const alignedOverlay: number[] = []

  for (let i = 0; i < rawSeries.length; i++) {
    const x = xValues[i]
    const y = rawSeries[i]
    if (x !== undefined && y !== undefined && Number.isFinite(x) && Number.isFinite(y)) {
      validX.push(x)
      validY.push(y)
      if (overlaySeries) {
        const ov = overlaySeries[i]
        if (ov !== undefined && Number.isFinite(ov)) {
          validOverlayFull.push({ x, y: ov })
          alignedPrimary.push(y)
          alignedOverlay.push(ov)
        }
      }
    }
  }

  const smoothed = movingAverage(validY, config.smoothingWindow)
  const baselineForAnomaly =
    config.smoothingWindow > 1
      ? smoothed
      : movingAverage(validY, Math.min(21, Math.max(5, Math.floor(validY.length / 40))))

  const anomalies = detectAnomalies(validX, validY, baselineForAnomaly, config.anomalyZThreshold)
  const stats = computeStats(validY)
  const spectrum = computeFFTSpectrum(validY, config.sampleRateHz)
  const dominantFrequencies = spectrum
    .slice()
    .sort((a, b) => b.magnitude - a.magnitude)
    .slice(0, 5)
  const histogram = computeHistogram(validY, 22)

  const rawPointsFull: Point2D[] = validX.map((x, idx) => ({ x, y: validY[idx]! }))
  const smoothedPointsFull: Point2D[] = validX.map((x, idx) => ({ x, y: smoothed[idx]! }))

  const rawPoints = config.enableLttb
    ? downsampleLTTB(rawPointsFull, config.lttbThreshold)
    : rawPointsFull
  const smoothedPoints = config.enableLttb
    ? downsampleLTTB(smoothedPointsFull, config.lttbThreshold)
    : smoothedPointsFull
  const overlayPoints =
    validOverlayFull.length > 0
      ? config.enableLttb
        ? downsampleLTTB(validOverlayFull, config.lttbThreshold)
        : validOverlayFull
      : []

  const comparison =
    alignedOverlay.length > 0 ? computeComparisonMetrics(alignedPrimary, alignedOverlay) : null

  const processTimeMs = Number((performance.now() - t0).toFixed(2))
  const originalCount = rawPointsFull.length
  const renderedCount = rawPoints.length
  const compressionRatio =
    originalCount > 0 ? Number(((1 - renderedCount / originalCount) * 100).toFixed(1)) : 0

  return {
    channel: config.channel,
    overlayChannel: config.overlayChannel,
    originalCount,
    renderedCount,
    compressionRatio,
    processTimeMs,
    rawPoints,
    smoothedPoints,
    overlayPoints,
    comparison,
    anomalies,
    stats,
    spectrum,
    dominantFrequencies,
    histogram,
  }
}
