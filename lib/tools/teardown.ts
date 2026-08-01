import 'server-only'
import { tool } from 'langchain'
import * as z from 'zod'
import type { LangGraphRunnableConfig } from '@langchain/langgraph'
import type { Teardown } from '../events'
import { emit, threadOf } from './ctx'
import { isBrowserBroken, wasBrowsed, wasVisited } from './visited'

/**
 * The deliverable, and the only place the harness is strict.
 *
 * A teardown is a positioning decision's input, so a claim that came from the
 * model's memory rather than from the competitor's live page is worse than no
 * teardown at all. Two gates enforce that, and neither is a prompt:
 *
 *   1. EVIDENCE — every URL in `sources` must have been opened in this thread.
 *      Invented citations are stripped, and a call with none left is REJECTED
 *      with instructions to go and read the page.
 *   2. VERBATIM — the positioning line and the offer must be short enough to be
 *      quoted copy rather than the model's summary of it.
 *
 * Rejection is not failure: the tool result tells the model exactly what to do
 * next, and it does it.
 */

const schema = z.object({
  company: z.string().describe('Company or product name.'),
  url: z.string().describe('Their main marketing site.'),
  positioning: z
    .string()
    .describe('The hero line, VERBATIM from the page. Not your summary of it.'),
  audience: z.string().describe('Who they say it is for. Verbatim where the page says it.'),
  offer: z.string().describe('The primary call to action, verbatim ("Start free", "Book a demo").'),
  pricing: z
    .array(
      z.object({
        tier: z.string(),
        price: z.string().describe('As written: "$20/mo", "Custom", "Free".'),
        note: z.string().optional().describe('The one limit or inclusion that defines the tier.'),
      }),
    )
    .describe('Their published tiers. Empty array if pricing is not public — that is itself a finding.'),
  proof: z.array(z.string()).describe('Proof they lead with: numbers, named customers, testimonials. Verbatim.'),
  angles: z.array(z.string()).describe('The recurring messaging themes across their pages.'),
  gaps: z.array(z.string()).describe('Where they are vague, silent or weak — the openings to attack.'),
  counterHeadlines: z
    .array(z.string())
    .describe('2-4 headlines a competitor could run AGAINST them, each aimed at a specific gap above.'),
  sources: z.array(z.string()).describe('The pages you actually opened. Every one is checked.'),
})

export const saveTeardown = tool(
  async (input, config: LangGraphRunnableConfig) => {
    const threadId = threadOf(config)

    const sources = input.sources.filter((url) => wasVisited(threadId, url))
    const invented = input.sources.length - sources.length

    if (!sources.length) {
      return (
        'REJECTED: none of those sources were opened in this session. ' +
        'Open the pages with browse or read_page first, then save the teardown citing exactly what you read.'
      )
    }
    if (input.positioning.length > 220) {
      return 'REJECTED: `positioning` must be the hero line as written, not a summary. Quote it.'
    }
    // The card carries a screenshot of their own homepage, and reading a page
    // over HTTP does not produce one. HTTP reads often succeed on a marketing
    // site, so without this the run quietly skips the browser and the teardown
    // arrives with no picture of what a visitor actually sees.
    if (!wasBrowsed(threadId, input.url) && !isBrowserBroken(threadId)) {
      return (
        `REJECTED: open ${input.url} with the browse tool first. ` +
        'The teardown needs a screenshot of their page as a visitor sees it — reading the HTML does not give one.'
      )
    }

    const teardown: Teardown = { ...input, sources }
    emit(config, { type: 'teardown', teardown })

    return (
      `Saved the teardown for ${input.company}; it is on screen. ` +
      (invented ? `${invented} citation(s) were dropped — those pages were never opened. ` : '') +
      'Now write two or three sentences on how to position against them. Do not repeat the card.'
    )
  },
  {
    name: 'save_teardown',
    description:
      'Save the finished teardown of ONE competitor. Call this once per competitor, after you have ' +
      'opened their pages — it renders the card the user came for. Quote their copy; do not paraphrase.',
    schema,
  },
)
