import 'server-only'
import type { LangGraphRunnableConfig } from '@langchain/langgraph'
import type { ToolEvent } from '../events'

/**
 * The two things every tool needs from its run: which conversation it belongs
 * to (so it reaches for the right browser session) and a way to say something
 * to the screen mid-call.
 *
 * `config.writer` is LangGraph's custom stream channel. It is how a tool that
 * takes fifteen seconds shows progress instead of looking hung — and how the
 * browser's live-view URL reaches the UI the moment the session opens, rather
 * than when the tool finally returns.
 */

export function threadOf(config: LangGraphRunnableConfig): string {
  const id = config.configurable?.thread_id
  return typeof id === 'string' ? id : 'default'
}

export function emit(config: LangGraphRunnableConfig, event: ToolEvent): void {
  config.writer?.(event)
}
