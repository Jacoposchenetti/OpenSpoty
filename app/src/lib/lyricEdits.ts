import type { LyricLine } from './lyrics'

/* Suona: where the lines of the lyrics break, changed by hand. A tap on a word
   starts a new line there; a tap on the first word of a line joins it to the one
   above. The edits are kept with the song (Song.lyricBreaks / lyricJoins), keyed by
   the start time of the original line, so they survive a new download of the words.
   Every word also knows where it came from: chords put over a word by hand
   (Song.chordPlace) point at the original line and the word's place in it. */

export const lineKey = (t: number) => t.toFixed(2)

export interface Word {
  orig: string // key of the original line
  idx: number // its place among the words of the original line
  oat: number // where it starts in the original line's text
  at: number // where it starts in the shown line's text
  t: number // when it is sung (worked out: lines only give their start)
  prev?: string // first word of an original line: the key of the original line before it
}

export interface ShownLine extends LyricLine {
  words: Word[]
}

/** how long a line takes to sing: until the next one, or about as long as its text if a pause follows */
export const lineSpan = (t: number, next: number, text: string) => Math.max(0.5, Math.min(next, t + Math.max(2, Math.min(9, text.length * 0.11))) - t)

export function applyLineEdits(lines: LyricLine[], breaks?: Record<string, number[]>, joins?: string[], duration = Infinity): ShownLine[] {
  const join = new Set(joins ?? [])
  const out: ShownLine[] = []
  let cur: { t: number; words: Array<Word & { text: string }> } | null = null
  const flush = () => {
    if (!cur) return
    let text = ''
    const words: Word[] = []
    for (const w of cur.words) {
      if (text) text += ' '
      words.push({ orig: w.orig, idx: w.idx, oat: w.oat, at: text.length, t: w.t, prev: w.prev })
      text += w.text
    }
    out.push({ t: cur.t, text, words })
    cur = null
  }
  lines.forEach((line, i) => {
    const key = lineKey(line.t)
    const next = lines[i + 1]?.t ?? duration
    const tokens = [...line.text.matchAll(/\S+/g)]
    if (!tokens.length) {
      // an empty line (a pause, ♪) stays on its own
      flush()
      out.push({ t: line.t, text: line.text, words: [] })
      return
    }
    const span = lineSpan(line.t, next, line.text)
    const cuts = new Set(breaks?.[key] ?? [])
    const prevKey = i > 0 ? lineKey(lines[i - 1].t) : undefined
    const prevHasWords = i > 0 && /\S/.test(lines[i - 1].text)
    tokens.forEach((m, idx) => {
      const oat = m.index ?? 0
      const t = idx === 0 ? line.t : line.t + (span * oat) / Math.max(1, line.text.length)
      const startsLine = idx === 0 ? !(prevKey && prevHasWords && join.has(prevKey)) : cuts.has(idx)
      if (startsLine || !cur) {
        flush()
        cur = { t, words: [] }
      }
      cur!.words.push({ orig: key, idx, oat, at: 0, t, prev: idx === 0 ? prevKey : undefined, text: m[0] })
    })
  })
  flush()
  return out
}

/** a tap on a word in "A capo": new line before it, or (first word of a line) joined to the line above */
export function toggleBreak(w: Word, firstInLine: boolean, breaks: Record<string, number[]>, joins: string[]): { breaks: Record<string, number[]>; joins: string[] } {
  const b = { ...breaks }
  let j = [...joins]
  if (firstInLine) {
    if (w.idx === 0) {
      if (w.prev) j = [...new Set([...j, w.prev])]
    } else {
      b[w.orig] = (b[w.orig] ?? []).filter((x) => x !== w.idx)
      if (!b[w.orig].length) delete b[w.orig]
    }
  } else if (w.idx === 0) {
    j = j.filter((x) => x !== w.prev)
  } else {
    b[w.orig] = [...new Set([...(b[w.orig] ?? []), w.idx])].sort((x, y) => x - y)
  }
  return { breaks: b, joins: j }
}
