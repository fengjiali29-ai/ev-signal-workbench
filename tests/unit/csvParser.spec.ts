import { describe, expect, it } from 'vitest'
import { parseCSVWithAudit } from '../../src/utils/csvParser'

describe('parseCSVWithAudit', () => {
  it('handles UTF-8 BOM and leading unnamed index column cleanly', () => {
    const csv = '\uFEFF,Mileage (km),SOH\n0,100.5,0.98\n1,200.5,0.97\n2,300.5,0.96\n'
    const parsed = parseCSVWithAudit(csv, 'soh.csv')

    expect(parsed.xLabel).toBe('Mileage (km)')
    expect(parsed.channels).toEqual(['SOH'])
    expect(parsed.xValues).toEqual([100.5, 200.5, 300.5])
    expect(parsed.series.SOH).toEqual([0.98, 0.97, 0.96])
    expect(parsed.quality.status).toBe('PASS')
    expect(parsed.quality.score).toBe(100)
  })

  it('detects missing cells, malformed rows, and non-monotonic X axis', () => {
    const csv = [
      'Time,Voltage,Current',
      '0,3.80,10.0',
      '2,3.82,10.2',
      '1,NaN,10.5', // non-monotonic X and NaN cell
      '3,3.85', // malformed missing column
      '4,3.86,10.6',
    ].join('\n')

    const parsed = parseCSVWithAudit(csv, 'dirty.csv')

    expect(parsed.quality.missingCells).toBeGreaterThanOrEqual(2)
    expect(parsed.quality.malformedRows).toBe(1)
    expect(parsed.quality.nonMonotonicCount).toBe(1)
    expect(parsed.quality.score).toBeLessThan(85)
    expect(parsed.quality.issues.length).toBeGreaterThanOrEqual(3)
  })

  it('throws clear error on empty CSV', () => {
    expect(() => parseCSVWithAudit('   ', 'empty.csv')).toThrow(/为空/)
  })
})
