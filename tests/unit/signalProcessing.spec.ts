import { describe, expect, it } from 'vitest'
import { generateSyntheticBenchmarkDataset } from '../../src/data/datasets'
import {
  computeComparisonMetrics,
  computeFFTSpectrum,
  computeStats,
  detectAnomalies,
  movingAverage,
  runSignalPipeline,
} from '../../src/utils/signalProcessing'

describe('signalProcessing DSP pipeline', () => {
  it('computes accurate MAE, RMSE, Max Error, and R2 for dual-channel overlay', () => {
    const labels = [0.95, 0.90, 0.85, 0.80]
    const preds = [0.94, 0.91, 0.84, 0.81]
    const metrics = computeComparisonMetrics(labels, preds)
    expect(metrics).not.toBeNull()
    expect(metrics!.mae).toBeCloseTo(0.01, 5)
    expect(metrics!.rmse).toBeCloseTo(0.01, 5)
    expect(metrics!.maxAbsError).toBeCloseTo(0.01, 5)
    expect(metrics!.r2).toBeGreaterThan(0.95)
  })
  it('accurately identifies dominant frequency of a pure sine wave via FFT', () => {
    const fs = 100
    const targetFreq = 12.5
    const n = 512
    const values = Array.from({ length: n }, (_, i) => 5 * Math.sin((2 * Math.PI * targetFreq * i) / fs))

    const spectrum = computeFFTSpectrum(values, fs, 512)
    const peak = spectrum.reduce((best, cur) => (cur.magnitude > best.magnitude ? cur : best), spectrum[0]!)

    expect(Math.abs(peak.frequency - targetFreq)).toBeLessThan(0.5)
  })

  it('reduces variance when applying moving average filter', () => {
    const noisy = Array.from({ length: 200 }, (_, i) => (i % 2 === 0 ? 10 : -10))
    const smoothed = movingAverage(noisy, 9)
    expect(computeStats(smoothed).std).toBeLessThan(computeStats(noisy).std)
  })

  it('detects injected spikes using residual Z-score detector', () => {
    const x = Array.from({ length: 120 }, (_, i) => i)
    const raw = x.map((i) => (i === 60 ? 25 : Math.sin(i / 10)))
    const baseline = movingAverage(raw, 15)
    const anomalies = detectAnomalies(x, raw, baseline, 3.0)

    expect(anomalies.length).toBeGreaterThanOrEqual(1)
    expect(anomalies[0]?.index).toBe(60)
  })

  it('processes 100,000-point synthetic benchmark with LTTB compression and detects harmonics & spikes', () => {
    const dataset = generateSyntheticBenchmarkDataset(100_000, 100)
    const result = runSignalPipeline(dataset.xValues, dataset.series['Pack Voltage (V)']!, {
      channel: 'Pack Voltage (V)',
      enableLttb: true,
      lttbThreshold: 1200,
      smoothingWindow: 15,
      anomalyZThreshold: 3.5,
      sampleRateHz: 100,
    })

    expect(result.originalCount).toBe(100_000)
    expect(result.renderedCount).toBe(1200)
    expect(result.compressionRatio).toBeGreaterThan(98)
    expect(result.anomalies.length).toBeGreaterThanOrEqual(5)
    // Top dominant frequency should be close to 2.5 Hz
    expect(Math.abs(result.dominantFrequencies[0]!.frequency - 2.5)).toBeLessThan(0.3)
  })
})
