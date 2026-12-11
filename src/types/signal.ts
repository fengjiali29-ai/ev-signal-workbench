export interface Point2D {
  x: number
  y: number
}

export interface AnomalyPoint {
  index: number
  x: number
  y: number
  zScore: number
  severity: 'warning' | 'critical'
}

export interface SpectrumBin {
  frequency: number
  magnitude: number
}

export interface HistogramBin {
  label: string
  min: number
  max: number
  count: number
}

export interface DescriptiveStats {
  count: number
  mean: number
  std: number
  min: number
  max: number
  median: number
  p95: number
  p99: number
  rms: number
}

export interface QualityIssue {
  id: string
  severity: 'info' | 'warning' | 'error'
  category: 'missing_value' | 'malformed_row' | 'non_monotonic_x' | 'extreme_outlier' | 'constant_channel'
  message: string
  count: number
}

export interface DataQualityReport {
  score: number
  status: 'PASS' | 'WARN' | 'FAIL'
  totalRows: number
  validRows: number
  missingCells: number
  malformedRows: number
  nonMonotonicCount: number
  issues: QualityIssue[]
}

export interface ParsedDataset {
  name: string
  xLabel: string
  channels: string[]
  xValues: number[]
  series: Record<string, number[]>
  quality: DataQualityReport
}

export interface ComparisonMetrics {
  mae: number
  rmse: number
  maxAbsError: number
  r2: number
}

export interface AnalysisConfig {
  channel: string
  overlayChannel?: string
  enableLttb: boolean
  lttbThreshold: number
  smoothingWindow: number
  anomalyZThreshold: number
  sampleRateHz: number
}

export interface AnalysisResult {
  channel: string
  overlayChannel?: string
  originalCount: number
  renderedCount: number
  compressionRatio: number
  processTimeMs: number
  rawPoints: Point2D[]
  smoothedPoints: Point2D[]
  overlayPoints: Point2D[]
  comparison: ComparisonMetrics | null
  anomalies: AnomalyPoint[]
  stats: DescriptiveStats
  spectrum: SpectrumBin[]
  dominantFrequencies: SpectrumBin[]
  histogram: HistogramBin[]
}

export interface DatasetPreset {
  id: string
  title: string
  subtitle: string
  tag: string
  sampleRateHz: number
  xUnit: string
  source: 'csv' | 'synthetic'
  url?: string
  defaultChannel?: string
  defaultOverlay?: string
}
