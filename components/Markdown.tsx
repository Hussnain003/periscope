import { Fragment, type ReactNode } from 'react'

/**
 * Just enough markdown for an answer: headings, lists, code, bold, links.
 *
 * A library would be four hundred kilobytes to render text a model wrote — and
 * the interesting failure here is not "the renderer lacks tables", it is a raw
 * URL that never became clickable, which this handles.
 */

function inline(text: string, key: number): ReactNode {
  const pattern = /(\[[^\]]+\]\(https?:\/\/[^)\s]+\))|(`[^`]+`)|(\*\*[^*]+\*\*)|(https?:\/\/[^\s<>)]+)/g
  const out: ReactNode[] = []
  let last = 0
  let match: RegExpExecArray | null
  let i = 0

  while ((match = pattern.exec(text))) {
    if (match.index > last) out.push(text.slice(last, match.index))
    const token = match[0]
    if (token.startsWith('[')) {
      const label = token.slice(1, token.indexOf(']'))
      const href = token.slice(token.indexOf('](') + 2, -1)
      out.push(<Link key={i++} href={href}>{label}</Link>)
    } else if (token.startsWith('`')) {
      out.push(
        <code key={i++} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em]">
          {token.slice(1, -1)}
        </code>,
      )
    } else if (token.startsWith('**')) {
      // Recursive, because models bold whole sentences — links included — and a
      // markdown link rendered as literal brackets is the tell that they didn't
      // survive the pass.
      out.push(
        <strong key={i++} className="font-semibold text-foreground">
          {inline(token.slice(2, -2), i)}
        </strong>,
      )
    } else {
      out.push(<Link key={i++} href={token}>{token.replace(/^https?:\/\//, '')}</Link>)
    }
    last = match.index + token.length
  }
  if (last < text.length) out.push(text.slice(last))
  return <Fragment key={key}>{out}</Fragment>
}

function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-primary underline decoration-primary/30 underline-offset-2 hover:decoration-primary"
    >
      {children}
    </a>
  )
}

export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  const lines = text.split('\n')
  let list: string[] = []
  let ordered = false
  let fence: string[] | null = null

  const flushList = () => {
    if (!list.length) return
    const items = list.map((item, i) => <li key={i}>{inline(item, i)}</li>)
    blocks.push(
      ordered ? (
        <ol key={blocks.length} className="ml-5 list-decimal space-y-1">{items}</ol>
      ) : (
        <ul key={blocks.length} className="ml-5 list-disc space-y-1 marker:text-muted-foreground">{items}</ul>
      ),
    )
    list = []
  }

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (fence) {
        blocks.push(
          <pre key={blocks.length} className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs">
            <code>{fence.join('\n')}</code>
          </pre>,
        )
        fence = null
      } else {
        flushList()
        fence = []
      }
      continue
    }
    if (fence) {
      fence.push(line)
      continue
    }

    // A blank line inside a list is still that list. Flushing here would split
    // one numbered list into three lists that each restart at 1.
    if (!line.trim()) continue

    const bullet = line.match(/^\s*[-*]\s+(.*)$/)
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/)
    if (bullet || numbered) {
      if (list.length && ordered !== Boolean(numbered)) flushList()
      ordered = Boolean(numbered)
      list.push((bullet ?? numbered)![1])
      continue
    }
    flushList()

    const heading = line.match(/^(#{1,4})\s+(.*)$/)
    if (heading) {
      blocks.push(
        <p key={blocks.length} className="pt-1 text-sm font-semibold text-foreground">
          {inline(heading[2], 0)}
        </p>,
      )
      continue
    }
    blocks.push(<p key={blocks.length}>{inline(line, 0)}</p>)
  }
  flushList()
  if (fence?.length) {
    blocks.push(
      <pre key={blocks.length} className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs">
        <code>{fence.join('\n')}</code>
      </pre>,
    )
  }

  return <div className="space-y-2.5 text-[0.94rem] leading-relaxed">{blocks}</div>
}
