import 'server-only'
import { MODEL, OPENROUTER_KEY } from './config'

/**
 * What the run actually cost, rather than a token count nobody can price.
 *
 * OpenRouter publishes per-token prices for every model it serves, so the rate
 * for whatever `PERISCOPE_MODEL` happens to be is one fetch away and cached for
 * the life of the process. If that fetch fails the UI shows tokens and a $0.00
 * model line — an honest gap, not a made-up number.
 */

let rates: Promise<{ prompt: number; completion: number }> | null = null

export function modelRates() {
  rates ??= fetch('https://openrouter.ai/api/v1/models', {
    headers: { Authorization: `Bearer ${OPENROUTER_KEY}` },
    signal: AbortSignal.timeout(10_000),
  })
    .then((r) => r.json() as Promise<{ data: { id: string; pricing: { prompt: string; completion: string } }[] }>)
    .then((body) => {
      const hit = body.data.find((m) => m.id === MODEL)
      return {
        prompt: Number(hit?.pricing.prompt ?? 0),
        completion: Number(hit?.pricing.completion ?? 0),
      }
    })
    .catch(() => ({ prompt: 0, completion: 0 }))
  return rates
}
