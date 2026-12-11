import { onBeforeUnmount, ref, toRaw } from 'vue'
import type { AnalysisConfig, AnalysisResult, ParsedDataset } from '../types/signal'
import { parseCSVWithAudit } from '../utils/csvParser'
import { runSignalPipeline } from '../utils/signalProcessing'
import type { WorkerRequest, WorkerResponse } from '../workers/signalWorker'

interface PendingCall<T> {
  resolve: (value: T) => void
  reject: (reason: Error) => void
}

export function useSignalEngine() {
  const isComputing = ref(false)
  const usingWorker = ref(false)

  let worker: Worker | null = null
  let reqId = 0
  const pending = new Map<number, PendingCall<unknown>>()

  if (typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('../workers/signalWorker.ts', import.meta.url), {
        type: 'module',
      })
      usingWorker.value = true
      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const resp = event.data
        const entry = pending.get(resp.id)
        if (!entry) return
        pending.delete(resp.id)
        if (resp.ok) {
          entry.resolve(resp.data)
        } else {
          entry.reject(new Error(resp.error))
        }
      }
      worker.onerror = () => {
        usingWorker.value = false
      }
    } catch {
      worker = null
      usingWorker.value = false
    }
  }

  function send<T>(request: Omit<WorkerRequest, 'id'>): Promise<T> {
    if (!worker) {
      return Promise.reject(new Error('Worker unavailable'))
    }
    const id = ++reqId
    return new Promise<T>((resolve, reject) => {
      pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
      })
      try {
        worker!.postMessage({ ...request, id })
      } catch (err) {
        pending.delete(id)
        reject(err instanceof Error ? err : new Error(String(err)))
      }
    })
  }

  async function parseCsv(text: string, name: string): Promise<ParsedDataset> {
    isComputing.value = true
    try {
      if (worker && usingWorker.value) {
        return await send<ParsedDataset>({ type: 'parseCsv', payload: { text, name } })
      }
      return parseCSVWithAudit(text, name)
    } finally {
      isComputing.value = false
    }
  }

  async function analyzeSignal(
    xValues: number[],
    series: number[],
    config: AnalysisConfig,
    overlaySeries?: number[],
  ): Promise<AnalysisResult> {
    isComputing.value = true
    try {
      const plainX = toRaw(xValues)
      const plainSeries = toRaw(series)
      const plainOverlay = overlaySeries ? toRaw(overlaySeries) : undefined
      const plainConfig = { ...toRaw(config) }
      if (worker && usingWorker.value) {
        return await send<AnalysisResult>({
          type: 'analyze',
          payload: {
            xValues: plainX,
            series: plainSeries,
            overlaySeries: plainOverlay,
            config: plainConfig,
          },
        })
      }
      return runSignalPipeline(plainX, plainSeries, plainConfig, plainOverlay)
    } finally {
      isComputing.value = false
    }
  }

  onBeforeUnmount(() => {
    worker?.terminate()
    pending.clear()
  })

  return {
    isComputing,
    usingWorker,
    parseCsv,
    analyzeSignal,
  }
}
