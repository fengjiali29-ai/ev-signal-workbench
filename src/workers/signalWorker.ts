import type { AnalysisConfig, AnalysisResult, ParsedDataset } from '../types/signal'
import { parseCSVWithAudit } from '../utils/csvParser'
import { runSignalPipeline } from '../utils/signalProcessing'

export type WorkerRequest =
  | { id: number; type: 'parseCsv'; payload: { text: string; name: string } }
  | {
      id: number
      type: 'analyze'
      payload: {
        xValues: number[]
        series: number[]
        overlaySeries?: number[]
        config: AnalysisConfig
      }
    }

export type WorkerResponse =
  | { id: number; ok: true; type: 'parseCsv'; data: ParsedDataset }
  | { id: number; ok: true; type: 'analyze'; data: AnalysisResult }
  | { id: number; ok: false; error: string }

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data
  try {
    if (msg.type === 'parseCsv') {
      const parsed = parseCSVWithAudit(msg.payload.text, msg.payload.name)
      const resp: WorkerResponse = { id: msg.id, ok: true, type: 'parseCsv', data: parsed }
      self.postMessage(resp)
      return
    }
    if (msg.type === 'analyze') {
      const result = runSignalPipeline(
        msg.payload.xValues,
        msg.payload.series,
        msg.payload.config,
        msg.payload.overlaySeries,
      )
      const resp: WorkerResponse = { id: msg.id, ok: true, type: 'analyze', data: result }
      self.postMessage(resp)
      return
    }
  } catch (err) {
    const resp: WorkerResponse = {
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    }
    self.postMessage(resp)
  }
}
