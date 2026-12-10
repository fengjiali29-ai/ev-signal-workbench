import type { Point2D } from '../types/signal'

/**
 * Largest-Triangle-Three-Buckets (LTTB) downsampling algorithm.
 * Reduces large time-series datasets to `threshold` points while preserving
 * visual peaks, valleys, and overall waveform shape.
 */
export function downsampleLTTB(data: Point2D[], threshold: number): Point2D[] {
  const length = data.length
  if (threshold >= length || threshold < 3) {
    return data.slice()
  }

  const sampled: Point2D[] = new Array(threshold)
  const bucketSize = (length - 2) / (threshold - 2)

  let sampledIndex = 0
  let a = 0 // Always retain the first data point
  sampled[sampledIndex++] = data[a]!

  for (let i = 0; i < threshold - 2; i++) {
    // Calculate average point in the next bucket
    const avgRangeStart = Math.floor((i + 1) * bucketSize) + 1
    let avgRangeEnd = Math.floor((i + 2) * bucketSize) + 1
    if (avgRangeEnd > length) {
      avgRangeEnd = length
    }

    const avgRangeLength = Math.max(1, avgRangeEnd - avgRangeStart)
    let avgX = 0
    let avgY = 0
    for (let j = avgRangeStart; j < avgRangeEnd; j++) {
      const pt = data[j]!
      avgX += pt.x
      avgY += pt.y
    }
    avgX /= avgRangeLength
    avgY /= avgRangeLength

    // Range for current bucket
    const rangeOffs = Math.floor(i * bucketSize) + 1
    const rangeTo = Math.min(Math.floor((i + 1) * bucketSize) + 1, length - 1)

    const pointA = data[a]!
    let maxArea = -1
    let nextA = rangeOffs

    for (let j = rangeOffs; j < rangeTo; j++) {
      const pt = data[j]!
      const area =
        Math.abs((pointA.x - avgX) * (pt.y - pointA.y) - (pointA.x - pt.x) * (avgY - pointA.y)) *
        0.5
      if (area > maxArea) {
        maxArea = area
        nextA = j
      }
    }

    sampled[sampledIndex++] = data[nextA]!
    a = nextA
  }

  // Always retain the last data point
  sampled[sampledIndex] = data[length - 1]!
  return sampled
}
