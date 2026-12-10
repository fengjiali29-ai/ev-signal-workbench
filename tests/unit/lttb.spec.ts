import { describe, expect, it } from 'vitest'
import { downsampleLTTB } from '../../src/utils/lttb'

describe('downsampleLTTB', () => {
  it('returns original array when length <= threshold', () => {
    const data = [
      { x: 0, y: 1 },
      { x: 1, y: 2 },
      { x: 2, y: 3 },
    ]
    expect(downsampleLTTB(data, 10)).toEqual(data)
    expect(downsampleLTTB(data, 3)).toEqual(data)
  })

  it('retains first and last endpoints exactly', () => {
    const data = Array.from({ length: 1000 }, (_, i) => ({ x: i, y: Math.sin(i / 20) }))
    const sampled = downsampleLTTB(data, 120)
    expect(sampled).toHaveLength(120)
    expect(sampled[0]).toEqual(data[0])
    expect(sampled[sampled.length - 1]).toEqual(data[data.length - 1])
  })

  it('preserves sharp spike peaks during aggressive downsampling', () => {
    const data = Array.from({ length: 5000 }, (_, i) => ({
      x: i,
      y: i === 2345 ? 99.5 : Math.sin(i / 100),
    }))
    const sampled = downsampleLTTB(data, 200)
    const maxY = Math.max(...sampled.map((p) => p.y))
    expect(maxY).toBe(99.5)
  })
})
