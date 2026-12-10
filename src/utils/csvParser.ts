import type { DataQualityReport, ParsedDataset, QualityIssue } from '../types/signal'

/**
 * Resilient CSV parser with automated Data Quality Audit (QA).
 * Handles UTF-8 BOM, unnamed leading index columns, missing values,
 * malformed column counts, and non-monotonic X axes.
 */
export function parseCSVWithAudit(rawText: string, datasetName = 'Custom CSV'): ParsedDataset {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim()
  if (!cleaned) {
    throw new Error('CSV 文件为空，请上传包含表头与数值数据的有效文件。')
  }

  const lines = cleaned.split(/\r?\n/).filter((line) => line.trim().length > 0)
  if (lines.length < 2) {
    throw new Error('CSV 至少需要包含 1 行表头和 1 行数据。')
  }

  const rawHeaders = splitCsvLine(lines[0]!)
  const hasUnnamedIndex = rawHeaders[0] === '' || rawHeaders[0]?.toLowerCase() === 'unnamed: 0'
  const startCol = hasUnnamedIndex ? 1 : 0
  const headers = rawHeaders
    .slice(startCol)
    .map((h, idx) => (h.trim() ? h.trim() : `Channel_${idx + 1}`))

  if (headers.length === 0) {
    throw new Error('未检测到有效的数据列。')
  }

  // Heuristic: if there are >= 2 columns and first column looks like an X axis (Mileage / Time / Index / Voltage / Sample)
  // or if there are >= 2 columns, use column 0 as X axis ONLY when explicitly X-like; otherwise synthesize sample index
  const firstHeaderLower = headers[0]!.toLowerCase()
  const useFirstColAsX =
    headers.length >= 2 &&
    (firstHeaderLower.includes('mileage') ||
      firstHeaderLower.includes('time') ||
      firstHeaderLower.includes('sample') ||
      firstHeaderLower === 'x' ||
      firstHeaderLower === 't')

  const xLabel = useFirstColAsX ? headers[0]! : 'Sample Index'
  const channelNames = useFirstColAsX ? headers.slice(1) : headers
  const channelOffsets = channelNames.map((_, idx) => startCol + (useFirstColAsX ? idx + 1 : idx))

  const xValues: number[] = []
  const series: Record<string, number[]> = {}
  for (const ch of channelNames) {
    series[ch] = []
  }

  let totalRows = 0
  let validRows = 0
  let missingCells = 0
  let malformedRows = 0
  let nonMonotonicCount = 0
  let prevX: number | null = null

  for (let i = 1; i < lines.length; i++) {
    totalRows++
    const cols = splitCsvLine(lines[i]!)
    if (cols.length < rawHeaders.length) {
      malformedRows++
    }

    const rawX = useFirstColAsX ? Number(cols[startCol]) : i - 1
    if (!Number.isFinite(rawX)) {
      missingCells++
      continue
    }

    if (prevX !== null && rawX < prevX) {
      nonMonotonicCount++
    }
    prevX = rawX

    let rowHasAtLeastOneValidValue = false
    const rowValues: number[] = []

    for (let c = 0; c < channelNames.length; c++) {
      const rawCell = cols[channelOffsets[c]!]
      const parsed = rawCell === undefined || rawCell.trim() === '' ? Number.NaN : Number(rawCell)
      if (!Number.isFinite(parsed)) {
        missingCells++
        rowValues.push(Number.NaN)
      } else {
        rowHasAtLeastOneValidValue = true
        rowValues.push(parsed)
      }
    }

    if (!rowHasAtLeastOneValidValue) {
      continue
    }

    validRows++
    xValues.push(rawX)
    for (let c = 0; c < channelNames.length; c++) {
      series[channelNames[c]!]!.push(rowValues[c]!)
    }
  }

  if (validRows === 0) {
    throw new Error('未能解析出有效数值行，请检查 CSV 分隔符与数据格式。')
  }

  const quality = buildQualityReport({
    totalRows,
    validRows,
    missingCells,
    malformedRows,
    nonMonotonicCount,
    series,
  })

  return {
    name: datasetName,
    xLabel,
    channels: channelNames,
    xValues,
    series,
    quality,
  }
}

function splitCsvLine(line: string): string[] {
  const result: string[] = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!
    if (ch === '"') {
      inQuotes = !inQuotes
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  result.push(current.trim())
  return result
}

function buildQualityReport(params: {
  totalRows: number
  validRows: number
  missingCells: number
  malformedRows: number
  nonMonotonicCount: number
  series: Record<string, number[]>
}): DataQualityReport {
  const { totalRows, validRows, missingCells, malformedRows, nonMonotonicCount, series } = params
  const issues: QualityIssue[] = []
  let score = 100

  if (malformedRows > 0) {
    const penalty = Math.min(30, Math.ceil((malformedRows / Math.max(1, totalRows)) * 100))
    score -= penalty
    issues.push({
      id: 'malformed-rows',
      severity: 'error',
      category: 'malformed_row',
      message: `检测到 ${malformedRows} 行列数与表头不匹配（可能存在截断或多余分隔符）`,
      count: malformedRows,
    })
  }

  if (missingCells > 0) {
    const penalty = Math.min(25, Math.max(5, Math.ceil((missingCells / Math.max(1, totalRows)) * 40)))
    score -= penalty
    issues.push({
      id: 'missing-cells',
      severity: missingCells > totalRows * 0.05 ? 'error' : 'warning',
      category: 'missing_value',
      message: `存在 ${missingCells} 个空值或非数值单元格（已在分析中自动隔离）`,
      count: missingCells,
    })
  }

  if (nonMonotonicCount > 0) {
    score -= Math.min(15, nonMonotonicCount > 5 ? 15 : 8)
    issues.push({
      id: 'non-monotonic',
      severity: 'warning',
      category: 'non_monotonic_x',
      message: `横轴存在 ${nonMonotonicCount} 处非单调回退（建议检查采样时间戳或里程排序）`,
      count: nonMonotonicCount,
    })
  }

  for (const [channel, values] of Object.entries(series)) {
    const valid = values.filter((v) => Number.isFinite(v))
    if (valid.length > 1) {
      const first = valid[0]!
      const isConstant = valid.every((v) => v === first)
      if (isConstant) {
        score -= 10
        issues.push({
          id: `constant-${channel}`,
          severity: 'info',
          category: 'constant_channel',
          message: `通道「${channel}」数值恒定为 ${first}，可能存在传感器卡死`,
          count: valid.length,
        })
      }
    }
  }

  score = Math.max(0, Math.min(100, score))
  const status = score >= 85 ? 'PASS' : score >= 60 ? 'WARN' : 'FAIL'

  return {
    score,
    status,
    totalRows,
    validRows,
    missingCells,
    malformedRows,
    nonMonotonicCount,
    issues,
  }
}
