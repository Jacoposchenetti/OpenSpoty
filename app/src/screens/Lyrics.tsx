import { ArrowDown, ArrowUp, Check, ChevronDown, Copy, EllipsisVertical, Guitar, Pencil, Minus, Pause, Play, Plus, RotateCcw, SlidersHorizontal, SlidersVertical, X } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useCardColour } from './LyricsCard'
import { SplitJob } from '../components/SplitJob'
import { ChordDiagramSheet } from './ChordDiagram'
import { Sheet, Spinner, useBackHandler } from '../components/ui'
import {
  applyEdits,
  chordName,
  detectKey,
  getChords,
  keyName,
  labelOf,
  layout,
  parse,
  prefersFlats,
  QUALITIES,
  shownChord,
  withAdds,
  type Anchor,
  type Block,
  type ChordData,
  type ChordSeg,
  type Display
} from '../lib/chords'
import { errMsg } from '../lib/format'
import { alignLyrics, getLyrics, type Lyrics } from '../lib/lyrics'
import { applyLineEdits, toggleBreak } from '../lib/lyricEdits'
import { nameParts } from '../lib/media'
import { usePlayback } from '../playback'
import { useStore } from '../store'
import { t as tr, localeTag } from '../lib/i18n'
import { fmtTime } from '../lib/format'
import { isNative } from '../lib/native'
import { STEM_META, type MixState, type StemId } from '../lib/types'
import { TempoSheet } from './Player'

function pref(key: string, fallback: string): string {
  try {
    return localStorage.getItem(`stemkit:${key}`) ?? fallback
  } catch {
    return fallback
  }
}
function setPref(key: string, v: string) {
  try {
    localStorage.setItem(`stemkit:${key}`, v)
  } catch {
    /* private mode */
  }
}

/* "Suona": everything for playing along in one page. The stems with their
   volumes, speed and key, the A-B loop, and the lyrics (synced, from LRCLIB)
   with the chords over them, recognised from the song itself. */
export function LyricsView({ songId, onClose }: { songId: string; onClose: () => void }) {
  const store = useStore()
  const pb = usePlayback()
  const song = store.getSong(songId)!
  const [lyrics, setLyrics] = useState<Lyrics | null>(null)
  const [showChords, setShowChords] = useState(pref('chords', '0') === '1')
  const [chords, setChords] = useState<ChordData | null>(null)
  const [pct, setPct] = useState<number | null>(null)
  const [chordErr, setChordErr] = useState<string | null>(null)
  const [capo, setCapo] = useState(Number(pref(`capo:${songId}`, '0')) || 0)
  const [simple, setSimple] = useState(pref('chords-simple', '0') === '1')
  const [editing, setEditing] = useState<ChordSeg | null>(null)
  // a tap on a chord shows how to play it. "Modifica": Accordi (tap a chord to change or move it,
  // a word to add one there) or A capo (tap a word to start a new line there, the first word of a line to join it up)
  const [diagram, setDiagram] = useState<ChordSeg | null>(null)
  const [editMode, setEditMode] = useState<'off' | 'chords' | 'lines'>('off')
  const [moving, setMoving] = useState<ChordSeg | null>(null)
  // a new chord: over a word, in a row you made (its order), or in a row the app made (by time)
  const [adding, setAdding] = useState<{ t: number; line?: string; at?: number; row?: string; i?: number } | null>(null)
  const [showTempo, setShowTempo] = useState(false)
  const [cur, setCur] = useState({ line: -1, chord: -1 })
  const [aligning, setAligning] = useState<{ pct: number; downloading: boolean } | null>(null)
  // the musical settings fold away (more room for the words); how the lyrics scroll
  const [panel, setPanel] = useState(pref('suona-panel', '0') === '1')
  const [scrollMode, setScrollMode] = useState<'follow' | 'auto'>(pref('scroll-mode', 'auto') === 'follow' ? 'follow' : 'auto')
  // px per second of song: by default the song's own pace (worked out below); one you set stays for this song
  const mySpeed = Number(pref(`scroll-speed:${songId}`, '0')) || 0
  const [scrollSpeed, setScrollSpeed] = useState(mySpeed || 30)
  // the song's own pace: the middle of the bar (from a quarter of it to nearly twice)
  const [pace, setPace] = useState(30)
  const ratio = scrollSpeed / pace
  const [scrollMenu, setScrollMenu] = useState(false)
  const setScroll = (r: number) => {
    const x = Math.max(0.25, Math.min(1.75, Math.round(r * 20) / 20))
    const px = Math.round(x * pace * 10) / 10
    setScrollSpeed(px)
    setPref(`scroll-speed:${songId}`, x === 1 ? '0' : String(px)) // at 100% it follows the song's pace again
  }
  const pickScroll = (m: 'follow' | 'auto') => (setScrollMode(m), setPref('scroll-mode', m), setScrollMenu(false))
  const [alignErr, setAlignErr] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useBackHandler(onClose)

  const load = (force = false) => {
    setLyrics(null)
    void getLyrics(song, force).then(setLyrics)
  }
  useEffect(() => load(), []) // eslint-disable-line react-hooks/exhaustive-deps

  // lyrics with only the words: their times come from the song (once, then saved)
  const align = (l: Lyrics) => {
    setAlignErr(null)
    setAligning({ pct: 0, downloading: false })
    alignLyrics(song, l, (pct, downloading) => setAligning({ pct, downloading }))
      .then(setLyrics)
      .catch((e) => setAlignErr(errMsg(e)))
      .finally(() => setAligning(null))
  }
  useEffect(() => {
    if (lyrics && !lyrics.synced && lyrics.plain && !lyrics.aligned && !aligning && !alignErr) align(lyrics)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lyrics])

  const analyse = (force = false) => {
    setChordErr(null)
    setPct(0)
    getChords(song, setPct, force)
      .then(setChords)
      .catch((e) => setChordErr(errMsg(e)))
      .finally(() => setPct(null))
  }
  useEffect(() => {
    if (showChords && !chords && pct === null && !chordErr) analyse()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showChords])

  const { segs, keyOf, anchors } = useMemo(
    () =>
      chords
        ? withAdds(applyEdits(chords.segments, song.chordEdits), song.chordAdds, song.chordPlace)
        : { segs: [] as ChordSeg[], keyOf: new Map<ChordSeg, string>(), anchors: new Map<ChordSeg, Anchor>() },
    [chords, song.chordEdits, song.chordAdds, song.chordPlace]
  )
  const key = useMemo(() => (chords ? detectKey(segs, chords.duration) : null), [segs, chords])
  const pitch = Math.round(pb.mix.pitch ?? 0)
  const d: Display = { shift: pitch - capo, flats: prefersFlats(key, pitch), simple }
  const rawLines = lyrics?.synced ?? lyrics?.aligned
  const lines = useMemo(
    () => (rawLines ? applyLineEdits(rawLines, song.lyricBreaks, song.lyricJoins, chords?.duration ?? (pb.duration || Infinity)) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rawLines, song.lyricBreaks, song.lyricJoins, chords]
  )
  const blocks = useMemo(
    () => (showChords && chords && lines?.length ? layout(lines, segs, chords.duration, anchors, song.chordRows) : null),
    [showChords, chords, lines, segs, anchors, song.chordRows]
  )

  // follow the song: the line being sung and the chord being played
  useEffect(() => {
    if (!lines?.length && !segs.length) return
    let raf = 0
    let last = ''
    const tick = () => {
      const t = pb.position() + 0.15
      let line = -1
      if (lines) for (let k = 0; k < lines.length && lines[k].t <= t; k++) line = k
      let chord = -1
      for (let k = 0; k < segs.length && segs[k][0] <= t; k++) chord = k
      const now = `${line}:${chord}`
      if (now !== last) {
        const lineChanged = !last.startsWith(`${line}:`)
        last = now
        setCur({ line, chord })
        if (scrollMode === 'follow' && line < 0 && lines?.some((l) => l.words.length)) {
          // the instrumental start: from the top, until the words begin
          if (lineChanged) box.current?.scrollTo({ top: 0, behavior: 'smooth' })
        } else if (scrollMode === 'follow' && (lineChanged || !lines?.length)) {
          const el =
            box.current?.querySelector<HTMLElement>(`[data-i="${Math.max(0, line)}"]`) ??
            box.current?.querySelector<HTMLElement>(`[data-c="${Math.max(0, chord)}"]`)
          el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [lines, segs, pb, scrollMode])

  // automatic: the whole text (all lit) moves up at a steady speed while the song plays. Where the song is
  // sits a third of the way down: above it the words already gone, below the ones to come. At the start
  // (the instrumental part) the text waits until the music gets there; a jump in the song (the bar
  // dragged, ±) brings the words of that moment there
  useEffect(() => {
    if (scrollMode !== 'auto') return
    const READ = 1 / 3
    let raf = 0
    let prev = performance.now()
    let acc = 0
    let lastPos = pb.position()
    // after a jump the steady scroll waits for the smooth one (moving the text now would stop it)
    let holdUntil = 0
    /** where the music is in the text at time t (px from the top of the text): between the timed lines
       (or the chords, with no words), from the very top at 0 s */
    const placeAt = (t: number): number | null => {
      const b = box.current
      if (!b) return null
      const top = b.getBoundingClientRect().top - b.scrollTop
      const pts: Array<{ t: number; y: number }> = [{ t: 0, y: 0 }]
      const timed = lines?.some((l) => l.words.length)
      for (const el of b.querySelectorAll<HTMLElement>(timed ? '[data-i]' : '[data-c]')) {
        const at = timed ? lines?.[Number(el.dataset.i)]?.t : segs[Number(el.dataset.c)]?.[0]
        if (at !== undefined) pts.push({ t: at, y: el.getBoundingClientRect().top - top })
      }
      pts.sort((x, y) => x.t - y.t)
      if (pts.length < 2) return null
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1]
        const c = pts[k]
        if (t <= c.t) return a.y + (c.t > a.t ? ((t - a.t) / (c.t - a.t)) * (c.y - a.y) : 0)
      }
      return pts[pts.length - 1].y
    }
    const jumpTo = (t: number) => {
      const b = box.current
      const y = placeAt(t)
      if (b && y !== null) b.scrollTo({ top: Math.max(0, y - b.clientHeight * READ), behavior: 'smooth' })
      holdUntil = performance.now() + 700
      acc = 0
    }
    // the start: still until the music reaches a third of the screen
    const waiting = (pos: number) => {
      const b = box.current
      if (!b || b.scrollTop > 2) return false
      const y = placeAt(pos)
      return y !== null && y < b.clientHeight * READ
    }
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - prev) / 1000)
      prev = now
      const pos = pb.position()
      const expected = lastPos + (pb.playing ? dt * (pb.mix.speed ?? 1) : 0)
      if (Math.abs(pos - expected) > 1.5) jumpTo(pos)
      lastPos = pos
      if (pb.playing && box.current && now >= holdUntil && !waiting(pos)) {
        acc += scrollSpeed * dt * (pb.mix.speed ?? 1) // at 80% the song (and the words) go slower
        const step = Math.floor(acc)
        if (step) {
          box.current.scrollTop += step
          acc -= step
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame((now) => {
      jumpTo(lastPos) // in step with the song from the start
      tick(now)
    })
    return () => cancelAnimationFrame(raf)
  }, [scrollMode, scrollSpeed, pb, lines, segs])

  // the song's pace: how far the words go on screen from the first timed line to the last, over their time
  useEffect(() => {
    if (scrollMode !== 'auto' || !lines || lines.length < 2) return
    const t0 = window.setTimeout(() => {
      const els = [...(box.current?.querySelectorAll<HTMLElement>('[data-i]') ?? [])]
      if (els.length < 2) return
      const first = els[0]
      const last = els[els.length - 1]
      const a = lines[Number(first.dataset.i)]?.t
      const b = lines[Number(last.dataset.i)]?.t
      if (a === undefined || b === undefined || b - a < 10) return
      const pace = (last.offsetTop - first.offsetTop) / (b - a)
      if (pace <= 0) return
      const p = Math.max(5, Math.min(120, Math.round(pace * 10) / 10))
      setPace(p)
      if (!mySpeed) setScrollSpeed(p)
    }, 300) // after the words (and chords) are laid out
    return () => clearTimeout(t0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollMode, lines, blocks, showChords])

  const toggleChords = () => {
    setShowChords(!showChords)
    setPref('chords', showChords ? '0' : '1')
  }
  // the chords stay as they are while the song plays (no lighting up)
  const chordSpan = (c: ChordSeg) => (
    <span
      className={`cc ${c[2] < 0.45 ? 'unsure' : ''}`}
      onClick={(e) => {
        e.stopPropagation()
        if (editMode === 'chords') setEditing(c)
        else if (editMode === 'off') setDiagram(c)
      }}
    >
      {chordName(c[1], d)}
    </span>
  )
  // "Modifica": a tap on a word
  const tapWord = (li: number, at: number) => {
    const line = lines?.[li]
    const w = line?.words.find((x) => x.at === at)
    if (!line || !w) return
    if (editMode === 'lines') {
      const next = toggleBreak(w, w === line.words[0], song.lyricBreaks ?? {}, song.lyricJoins ?? [])
      store.updateSong(song.id, { lyricBreaks: next.breaks, lyricJoins: next.joins })
    } else if (editMode === 'chords') {
      if (moving) moveTo({ line: w.orig, at: w.oat }, w.t)
      else setAdding({ t: w.t, line: w.orig, at: w.oat })
    }
  }
  // the chord being moved goes there: over a word, in a row you made, or (a row the app made) at that time
  const moveTo = (a: Anchor, t: number) => {
    const k = moving && keyOf.get(moving)
    setMoving(null)
    if (!k) return
    if (k.startsWith('+'))
      store.updateSong(song.id, {
        chordAdds: (song.chordAdds ?? []).map((x) => (`+${x.id}` === k ? { id: x.id, label: x.label, t, ...a } : x))
      })
    else store.updateSong(song.id, { chordPlace: { ...(song.chordPlace ?? {}), [k]: a.line !== undefined || a.row !== undefined ? a : { t } } })
  }
  // a row of chords only: "+" adds one at its end (or the chord being moved goes there)
  const rowPlus = (b: Extract<Block, { kind: 'chords' }>) => {
    const lastT = b.chords[b.chords.length - 1]?.[0]
    if (b.row) {
      const i = b.chords.reduce((m, c) => Math.max(m, anchors.get(c)?.i ?? 0), 0) + 1
      const t = lastT ?? rowTime(b.after)
      if (moving) moveTo({ row: b.row, i }, t)
      else setAdding({ t, row: b.row, i })
    } else {
      // a row the app made: the new chord sounds just after its last one
      const t = (lastT ?? b.t) + 0.05
      if (moving) moveTo({ t }, t)
      else setAdding({ t })
    }
  }
  // when a row you made sounds: right after the line it follows
  const rowTime = (after: string) => {
    if (!after || !lines?.length) return 0
    const l = lines.find((x) => x.words.some((w) => w.orig === after)) ?? lines.find((x) => x.t.toFixed(2) === after)
    return (l?.t ?? 0) + 0.01
  }
  const newRow = (after: string) => store.updateSong(song.id, { chordRows: [...(song.chordRows ?? []), { id: Date.now().toString(36), after }] })
  const dropRow = (id: string) =>
    store.updateSong(song.id, {
      chordRows: (song.chordRows ?? []).filter((r) => r.id !== id),
      // its chords: the added ones go, the moved ones go back where they were heard
      chordAdds: (song.chordAdds ?? []).filter((a) => a.row !== id),
      chordPlace: Object.fromEntries(Object.entries(song.chordPlace ?? {}).filter(([, a]) => a.row !== id))
    })
  // the places a row of chords can be: before the words, then after each original line
  const slots = useMemo(() => ['', ...(rawLines ?? []).map((l) => l.t.toFixed(2))], [rawLines])
  /** a whole row of chords one line up or down; a row the app made becomes one of yours, with its chords */
  const moveRow = (b: Extract<Block, { kind: 'chords' }>, dir: -1 | 1) => {
    const target = slots[slots.indexOf(b.after) + dir]
    if (target === undefined) return
    if (b.row) {
      store.updateSong(song.id, { chordRows: (song.chordRows ?? []).map((r) => (r.id === b.row ? { ...r, after: target } : r)) })
      return
    }
    const id = Date.now().toString(36)
    const place = { ...(song.chordPlace ?? {}) }
    let adds = song.chordAdds ?? []
    b.chords.forEach((c, i) => {
      const k = keyOf.get(c)
      if (!k) return
      if (k.startsWith('+')) adds = adds.map((a) => (`+${a.id}` === k ? { id: a.id, label: a.label, t: a.t, row: id, i } : a))
      else place[k] = { row: id, i }
    })
    store.updateSong(song.id, { chordRows: [...(song.chordRows ?? []), { id, after: target }], chordPlace: place, chordAdds: adds })
  }
  /** a copy of a row of chords right under it (a part played again): a row of yours with the same chords */
  const copyRow = (b: Extract<Block, { kind: 'chords' }>) => {
    const id = Date.now().toString(36)
    const rows = [...(song.chordRows ?? [])]
    const at = b.row ? rows.findIndex((r) => r.id === b.row) + 1 : rows.length
    rows.splice(at > 0 ? at : rows.length, 0, { id, after: b.after })
    const copies = b.chords.map((c, i) => ({ id: `${id}${i}`, label: c[1], t: c[0] + 0.001 * (i + 1), row: id, i }))
    // a row the app made comes before the rows of yours after the same line: the copy goes first among them
    if (!b.row) {
      rows.splice(rows.length - 1, 1)
      const first = rows.findIndex((r) => r.after === b.after)
      rows.splice(first < 0 ? rows.length : first, 0, { id, after: b.after })
    }
    store.updateSong(song.id, { chordRows: rows, chordAdds: [...(song.chordAdds ?? []), ...copies] })
  }
  const editChords = editMode === 'chords'
  // the words of a piece of a line, each one tappable while editing
  const wordsOf = (text: string, from: number, li: number): React.ReactNode => {
    if (editMode === 'off') return text
    const out: React.ReactNode[] = []
    for (const m of text.matchAll(/\S+|\s+/g)) {
      const at = from + (m.index ?? 0)
      out.push(
        /\S/.test(m[0]) ? (
          <span
            key={at}
            className={`w ${editMode === 'lines' && li > 0 && lines?.[li]?.words[0]?.at === at ? 'first' : ''}`}
            onClick={(e) => {
              e.stopPropagation()
              tapWord(li, at)
            }}
          >
            {m[0]}
          </span>
        ) : (
          m[0]
        )
      )
    }
    return out
  }
  const seek = (t: number) => {
    if (editMode === 'off') pb.seek(t)
  }
  const lineEdits = !!(song.lyricJoins?.length || Object.keys(song.lyricBreaks ?? {}).length)
  const { name, artist } = nameParts(song.title)
  const mix = pb.mix
  const update = (next: MixState) => pb.setMix(next)
  const colour = useCardColour(song) // the same look as the lyrics card under the player
  const speed = mix.speed ?? 1
  const setSpeed = (v: number) => update({ ...mix, speed: Math.max(0.5, Math.min(1.5, Math.round(v * 100) / 100)) })
  // the key moves the music, and the chords with it
  const setPitch = (v: number) => update({ ...mix, pitch: Math.max(-6, Math.min(6, v)) })

  return (
    <div className={`lyrics ly-style ${scrollMode === 'auto' ? 'auto-scroll' : ''}`} style={{ background: `linear-gradient(180deg, ${colour.bg} 0%, ${colour.bg} 35%, var(--bg) 100%)`, ['--ly-text' as string]: colour.text }}>
      <header className="player-head">
        <button className="icon-btn" onClick={onClose} aria-label={tr('Chiudi')}>
          <ChevronDown />
        </button>
        <div className="player-title">
          <div className="title">{name}</div>
          <div className="sub">{artist || (lines ? tr('Testo sincronizzato') : tr('Testo'))}</div>
        </div>
        <button className={`chords-btn ${showChords ? 'on' : ''}`} onClick={toggleChords} aria-label={tr('Accordi')}>
          <Guitar />
          <small>{tr('Accordi')}</small>
        </button>
      </header>

      {/* how the lyrics scroll: automatic (all lit, at the speed of the bar) or following the words */}
      <div className="scroll-row">
        <span className="scroll-label">{tr('Scorrimento')}</span>
        {scrollMode === 'auto' ? (
          <>
            <button className="step-btn" onClick={() => setScroll(ratio - 0.1)} disabled={ratio <= 0.26} aria-label={tr('Più lento')}>
              <Minus />
            </button>
            <input
              type="range"
              min={0.25}
              max={1.75}
              step={0.05}
              value={Math.max(0.25, Math.min(1.75, ratio))}
              onChange={(e) => setScroll(Number(e.target.value))}
              aria-label={tr('Velocità dello scorrimento')}
            />
            <button className="step-btn" onClick={() => setScroll(ratio + 0.1)} disabled={ratio >= 1.74} aria-label={tr('Più veloce')}>
              <Plus />
            </button>
            {/* 100% = the song's own pace; a tap brings it back there */}
            <button className="scroll-value" onClick={() => setScroll(1)} aria-label={tr('Velocità della canzone')}>
              {Math.round(ratio * 100)}%
            </button>
          </>
        ) : (
          <span className="scroll-follow">{tr('Segue il testo')}</span>
        )}
        <button className="icon-btn" onClick={() => setScrollMenu(true)} aria-label={tr('Tipo di scorrimento')}>
          <EllipsisVertical />
        </button>
      </div>
      {scrollMenu && (
        <Sheet title={tr('Scorrimento')} onClose={() => setScrollMenu(false)}>
          <button className={scrollMode === 'auto' ? 'on' : ''} onClick={() => pickScroll('auto')}>
            {scrollMode === 'auto' ? <Check /> : <span className="check-space" />} {tr('Automatico')}
            <small className="muted block">{tr('Tutto il testo acceso, scorre da solo alla velocità della barra')}</small>
          </button>
          <button className={scrollMode === 'follow' ? 'on' : ''} onClick={() => pickScroll('follow')}>
            {scrollMode === 'follow' ? <Check /> : <span className="check-space" />} {tr('Segue il testo')}
            <small className="muted block">{tr('Si accende la riga cantata e il testo la segue a piccoli scatti')}</small>
          </button>
        </Sheet>
      )}

      <button className={`suona-toggle ${panel ? 'open' : ''}`} onClick={() => (setPanel(!panel), setPref('suona-panel', panel ? '0' : '1'))}>
        <SlidersHorizontal /> {tr('Velocità, tracce, tono e accordi')}
        <ChevronDown className="chev" />
      </button>
      {((showChords && chords) || !!lines?.length) && (
        <div className="edit-bar">
          <button
            className={`edit-chords ${editMode !== 'off' ? 'on' : ''}`}
            onClick={() => (setMoving(null), setEditMode(editMode !== 'off' ? 'off' : showChords && chords ? 'chords' : 'lines'))}
          >
            {editMode !== 'off' ? <Check /> : <Pencil />} {editMode !== 'off' ? tr('Fine') : showChords && chords ? tr('Modifica accordi e righe') : tr('Modifica le righe')}
          </button>
          {editMode !== 'off' && (
            <>
              <span className="edit-tabs">
                {showChords && chords && (
                  <button className={editMode === 'chords' ? 'on' : ''} onClick={() => (setMoving(null), setEditMode('chords'))}>
                    {tr('Accordi')}
                  </button>
                )}
                {!!lines?.length && (
                  <button className={editMode === 'lines' ? 'on' : ''} onClick={() => (setMoving(null), setEditMode('lines'))}>
                    {tr('A capo')}
                  </button>
                )}
              </span>
              <span className="edit-hint">
                {editMode === 'lines'
                  ? tr('Tocca una parola per andare a capo prima di lei; tocca la prima parola di una riga per unirla a quella sopra.')
                  : moving
                    ? tr('Tocca la parola (o il + di una riga di accordi) dove mettere {chord}.', { chord: chordName(moving[1], d) })
                    : tr('Tocca un accordo per cambiarlo o spostarlo, una parola per aggiungerne uno. Con «+ Accordi» aggiungi una riga di soli accordi.')}
                {moving && (
                  <button className="link-btn small" onClick={() => setMoving(null)}>
                    {tr('Annulla')}
                  </button>
                )}
                {editMode === 'lines' && lineEdits && (
                  <button className="link-btn small" onClick={() => store.updateSong(song.id, { lyricBreaks: {}, lyricJoins: [] })}>
                    {tr('Righe originali')}
                  </button>
                )}
              </span>
            </>
          )}
        </div>
      )}
      {/* the separation is shown here too while the panel is closed */}
      {!panel && store.deviceJob?.songId === song.id && <SplitJob compact />}
      <div className={`suona-panel ${panel ? 'open' : ''}`}>
        <div className="suona-panel-inner">
          <SpeedSlider value={speed} onChange={setSpeed} />
          {/* the metronome (BeatBar) is off for now: not reliable yet, and the play bar needs the room */}
          <Mixer songId={songId} mix={mix} onChange={update} />


          <div className="chord-bar">
            <span className="stepper-mini">
              <button onClick={() => setPitch(pitch - 1)} aria-label={tr('Mezzo tono sotto')}>
                <Minus />
              </button>
              <span>{tr('Tono')} {pitch > 0 ? `+${pitch}` : pitch || '0'}</span>
              <button onClick={() => setPitch(pitch + 1)} aria-label={tr('Mezzo tono sopra')}>
                <Plus />
              </button>
            </span>
            <button className="more" onClick={() => setShowTempo(true)} aria-label={tr('BPM e count-in')}>
              <SlidersHorizontal />
            </button>
            {!isNative && <span className="muted small">{tr('velocità e tono: solo sul telefono')}</span>}
          </div>

          {showChords && chords && (
            <div className="chord-bar">
              {key && <span className="key">{keyName(key, pitch, localeTag() === 'it-IT' ? 'it' : 'en')}</span>}
              <span className="capo">
                <button onClick={() => (setCapo(Math.max(0, capo - 1)), setPref(`capo:${songId}`, String(Math.max(0, capo - 1))))} aria-label={tr('Capotasto giù')}>
                  <Minus />
                </button>
                {tr('Capo')} {capo || tr('no')}
                <button onClick={() => (setCapo(Math.min(9, capo + 1)), setPref(`capo:${songId}`, String(Math.min(9, capo + 1))))} aria-label={tr('Capotasto su')}>
                  <Plus />
                </button>
              </span>
              <button className={`simple ${simple ? 'on' : ''}`} onClick={() => (setSimple(!simple), setPref('chords-simple', simple ? '0' : '1'))}>
                {tr('Semplici')}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className={`lyrics-body ${showChords ? 'with-chords' : ''} ${editMode !== 'off' ? `editing editing-${editMode}` : ''}`} ref={box}>
        {showChords && pct !== null && (
          <div className="chord-wait">
            <Spinner size={26} />
            <span>{tr('Riconosco gli accordi…')} {pct}%</span>
            <span className="muted small">{tr('Una volta sola per canzone: poi restano salvati.')}</span>
          </div>
        )}
        {showChords && chordErr && (
          <div className="notice error">
            {chordErr} <button onClick={() => analyse()}>{tr('Riprova')}</button>
          </div>
        )}
        {!lyrics && !showChords && (
          <div className="page-loading">
            <Spinner size={26} />
          </div>
        )}
        {lyrics && !lyrics.found && !(showChords && chords) && (
          <div className="empty">
            <p className="big">{tr('Testo non trovato')}</p>
            <p>{tr('LRCLIB non ha questa canzone (o il titolo è scritto in modo diverso).')}</p>
            <button onClick={() => load(true)}>{tr('Riprova')}</button>
          </div>
        )}

        {blocks && editChords && (
          <button className="row-add" onClick={() => newRow('')}>
            <Plus /> {tr('Accordi')}
          </button>
        )}
        {blocks
          ? blocks.map((b, k) =>
              b.kind === 'chords' ? (
                // a row you made with no chords yet shows only while editing
                (b.chords.length > 0 || editChords) && (
                  <div key={k} className={`chord-row ${b.row ? 'mine' : ''}`} data-c={b.chords.length ? segs.indexOf(b.chords[0]) : undefined} onClick={() => b.chords.length && seek(b.t)}>
                    {b.chords.map((c, j) => (
                      <span key={j}>{chordSpan(c)}</span>
                    ))}
                    {editChords && (
                      <>
                        <button
                          className="row-plus"
                          onClick={(e) => (e.stopPropagation(), rowPlus(b))}
                          aria-label={moving ? tr('Metti qui {chord}', { chord: chordName(moving[1], d) }) : tr('Aggiungi un accordo a questa riga')}
                        >
                          <Plus />
                        </button>
                        {b.chords.length > 0 && (
                          <>
                            <button className="row-x" onClick={(e) => (e.stopPropagation(), copyRow(b))} aria-label={tr('Duplica la riga di accordi')}>
                              <Copy />
                            </button>
                            <button
                              className="row-x"
                              disabled={slots.indexOf(b.after) <= 0}
                              onClick={(e) => (e.stopPropagation(), moveRow(b, -1))}
                              aria-label={tr('Sposta la riga di accordi in su')}
                            >
                              <ArrowUp />
                            </button>
                            <button
                              className="row-x"
                              disabled={slots.indexOf(b.after) < 0 || slots.indexOf(b.after) >= slots.length - 1}
                              onClick={(e) => (e.stopPropagation(), moveRow(b, 1))}
                              aria-label={tr('Sposta la riga di accordi in giù')}
                            >
                              <ArrowDown />
                            </button>
                          </>
                        )}
                        {b.row && (
                          <button className="row-x" onClick={(e) => (e.stopPropagation(), dropRow(b.row!))} aria-label={tr('Togli questa riga di accordi')}>
                            <X />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )
              ) : (
                <Fragment key={k}>
                <button
                  key={k}
                  data-i={b.index}
                  className={`lyric chorded ${b.index === cur.line ? 'now' : b.index < cur.line ? 'past' : ''}`}
                  onClick={() => seek(b.t)}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  {b.parts.map((p, j) => (
                    <span key={j} className="cp">
                      {p.chord ? chordSpan(p.chord) : <span className="cc none">{' '}</span>}
                      <span className="ct">{wordsOf(p.text, b.start[j], b.index)}</span>
                    </span>
                  ))}
                </button>
                {/* while editing: a row of chords only can go after this line (an instrumental part) */}
                {editChords && lines?.[b.index + 1]?.words[0]?.orig !== b.key && (
                  <button className="row-add" onClick={() => newRow(b.key)}>
                    <Plus /> {tr('Accordi')}
                  </button>
                )}
                </Fragment>
              )
            )
          : showChords && chords && (
              // no synced lyrics: the chords in time, then the words if there are any
              <div className="chord-sheet">
                {segs
                  .filter((s) => s[1] !== 'N')
                  .map((c) => (
                    <span key={c[0]} data-c={segs.indexOf(c)} onClick={() => seek(c[0])}>
                      {chordSpan(c)}
                    </span>
                  ))}
              </div>
            )}

        {!blocks &&
          lines?.map((l, i) => (
            <button
              key={i}
              data-i={i}
              className={`lyric ${i === cur.line ? 'now' : i < cur.line ? 'past' : ''}`}
              onClick={() => seek(l.t)}
              onContextMenu={(e) => e.preventDefault()}
            >
              {l.text ? wordsOf(l.text, 0, i) : '♪'}
            </button>
          ))}
        {aligning && (
          <div className="align-note">
            <Spinner size={16} />
            {aligning.downloading
              ? `${tr('Scarico il riconoscimento del canto (57 MB, una volta sola)')} · ${aligning.pct}%`
              : `${tr('Metto il testo a tempo con la musica')} · ${aligning.pct}%`}
          </div>
        )}
        {alignErr && (
          <div className="align-note">
            {alignErr}
            <button className="link-btn small" onClick={() => lyrics && align(lyrics)}>
              {tr('Riprova')}
            </button>
          </div>
        )}
        {lyrics && !lines && lyrics.plain && <pre className="lyrics-plain">{lyrics.plain}</pre>}
        {lyrics?.instrumental && !lines && !lyrics.plain && !showChords && <p className="muted">{tr('Brano strumentale.')}</p>}
        {lyrics?.found && (
          <p className="credits">
            {tr('Testi da LRCLIB')}
            {lyrics.aligned && !lyrics.synced ? ` · ${tr('tempi ricavati dalla voce')}` : ''}
            {showChords && chords ? ` · ${tr('accordi riconosciuti dall’audio: toccane uno per correggerlo')}` : ''}
          </p>
        )}
        {lyrics?.aligned && !lyrics.synced && !aligning && (
          <button className="link-btn small" onClick={() => align({ ...lyrics, aligned: undefined })}>
            <RotateCcw /> {tr('Ricalcola i tempi del testo')}
          </button>
        )}
        {showChords && chords && (
          <button className="link-btn small" onClick={() => analyse(true)}>
            <RotateCcw /> {tr('Rianalizza')}
          </button>
        )}
      </div>

      <PlayBar />
      {showTempo && <TempoSheet song={song} mix={mix} onChange={update} onClose={() => setShowTempo(false)} />}

      {diagram && (() => {
        const sc = shownChord(diagram[1], d)
        return sc ? <ChordDiagramSheet name={chordName(diagram[1], d)} root={sc.root} quality={sc.quality} capo={capo} onClose={() => setDiagram(null)} /> : null
      })()}
      {editing &&
        (() => {
          const k = keyOf.get(editing) ?? editing[0].toFixed(2)
          const added = k.startsWith('+')
          return (
            <ChordEditor
              seg={editing}
              d={d}
              added={added}
              placed={!added && !!song.chordPlace?.[k]}
              onClose={() => setEditing(null)}
              onMove={() => (setMoving(editing), setEditing(null))}
              onUnplace={() => {
                const p = { ...(song.chordPlace ?? {}) }
                delete p[k]
                store.updateSong(song.id, { chordPlace: p })
                setEditing(null)
              }}
              onSave={(label) => {
                if (added) {
                  const adds = song.chordAdds ?? []
                  store.updateSong(song.id, { chordAdds: label ? adds.map((a) => (`+${a.id}` === k ? { ...a, label } : a)) : adds.filter((a) => `+${a.id}` !== k) })
                } else {
                  const edits = { ...(song.chordEdits ?? {}) }
                  if (label === null) delete edits[k]
                  else edits[k] = label
                  store.updateSong(song.id, { chordEdits: edits })
                }
                setEditing(null)
              }}
            />
          )
        })()}
      {adding && (
        <ChordEditor
          seg={[adding.t, segs.filter((c) => c[0] <= adding.t && c[1] !== 'N').pop()?.[1] ?? 'C', 1]}
          d={d}
          isNew
          onClose={() => setAdding(null)}
          onSave={(label) => {
            if (label) {
              const id = Date.now().toString(36)
              store.updateSong(song.id, { chordAdds: [...(song.chordAdds ?? []), { id, label, ...adding }] })
            }
            setAdding(null)
          }}
        />
      )}
    </div>
  )
}

const QUALITY_NAMES: Record<string, string> = {
  maj: 'maggiore',
  min: 'minore',
  '7': '7',
  maj7: 'maj7',
  min7: 'm7',
  sus4: 'sus4',
  sus2: 'sus2',
  dim: 'dim',
  aug: 'aug',
  maj6: '6',
  min6: 'm6',
  dim7: 'dim7',
  hdim7: 'm7♭5',
  minmaj7: 'm(maj7)'
}

/** fix a chord: root and type as shown (key change and capo included), saved in the original key */
function ChordEditor({
  seg,
  d,
  onClose,
  onSave,
  isNew,
  added,
  placed,
  onMove,
  onUnplace
}: {
  seg: ChordSeg
  d: Display
  onClose: () => void
  onSave: (label: string | null) => void
  isNew?: boolean // a new chord over a word
  added?: boolean // one added by hand
  placed?: boolean // one moved over another word
  onMove?: () => void
  onUnplace?: () => void
}) {
  const c = parse(seg[1])
  const [root, setRoot] = useState(c ? (((c.root + d.shift) % 12) + 12) % 12 : 0)
  const [quality, setQuality] = useState(c?.quality ?? 'maj')
  const names = d.flats ? ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] : ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  const label = labelOf(root - d.shift, quality)
  return (
    <Sheet title={isNew ? tr('Nuovo accordo su questa parola') : tr('Accordo a {time}', { time: `${Math.floor(seg[0] / 60)}:${String(Math.floor(seg[0] % 60)).padStart(2, '0')}` })} onClose={onClose}>
      <div className="chord-grid">
        {names.map((n, i) => (
          <button key={n} className={i === root ? 'active' : ''} onClick={() => setRoot(i)}>
            {n}
          </button>
        ))}
      </div>
      <div className="chord-grid q">
        {QUALITIES.map((q) => (
          <button key={q} className={q === quality ? 'active' : ''} onClick={() => setQuality(q)}>
            {tr(QUALITY_NAMES[q])}
          </button>
        ))}
      </div>
      <button className="primary" onClick={() => onSave(label)}>
        {tr('Usa')} {chordName(label, { ...d, simple: false })}
      </button>
      {onMove && <button onClick={onMove}>{tr('Spostalo su un’altra parola')}</button>}
      {placed && onUnplace && <button onClick={onUnplace}>{tr('Rimettilo dove l’ha sentito')}</button>}
      {!isNew && <button onClick={() => onSave(added ? null : '')}>{added ? tr('Togli questo accordo') : tr('Nessun accordo qui')}</button>}
      {!isNew && !added && <button onClick={() => onSave(null)}>{tr('Ripristina quello riconosciuto')}</button>}
    </Sheet>
  )
}

/** voice and instruments, small: tap to mute, slider for the volume, S = solo */
function Mixer({ songId, mix, onChange }: { songId: string; mix: MixState; onChange: (m: MixState) => void }) {
  const store = useStore()
  const song = store.getSong(songId)!
  if (!song.stems.length) {
    const job = store.deviceJob
    return (
      <div className="mixer-empty">
        {/* the separation is shown only here, where the tracks will be */}
        {job && job.songId === song.id ? (
          <SplitJob compact />
        ) : job?.state === 'running' && job.queue?.includes(song.title) ? (
          <span className="muted small">
            <Spinner size={14} /> {tr('In coda: “{name}”', { name: nameParts(song.title).name })}
          </span>
        ) : (
          <button className="small" onClick={() => void store.splitLater(song)}>
            <SlidersVertical /> {tr('Separa voce e strumenti')}
          </button>
        )}
      </div>
    )
  }
  const audible = (id: StemId) => (mix.solo.length ? mix.solo.includes(id) : !mix.muted.includes(id))
  const toggleMute = (id: StemId) => onChange({ ...mix, muted: mix.muted.includes(id) ? mix.muted.filter((x) => x !== id) : [...mix.muted, id] })
  const toggleSolo = (id: StemId) => onChange({ ...mix, solo: mix.solo.includes(id) ? mix.solo.filter((x) => x !== id) : [...mix.solo, id] })
  return (
    <div className="mixer">
      {song.stems.map((id) => {
        const meta = STEM_META[id]
        const on = audible(id)
        return (
          <div key={id} className={`mx ${on ? 'on' : 'off'}`} style={{ ['--c' as string]: meta.color }}>
            <button className="mx-name" onClick={() => toggleMute(id)} disabled={!!mix.solo.length} aria-label={`${tr(meta.label)}: ${on ? tr('attiva') : tr('silenziata')}`}>
              {tr(meta.label)}
            </button>
            <input
              type="range"
              min={0}
              max={1.25}
              step={0.01}
              value={mix.vols[id] ?? 1}
              onChange={(e) => onChange({ ...mix, vols: { ...mix.vols, [id]: Number(e.target.value) } })}
              aria-label={`${tr('Volume')} ${tr(meta.label)}`}
            />
            <button className={`mx-solo ${mix.solo.includes(id) ? 'active' : ''}`} onClick={() => toggleSolo(id)} aria-label={`Solo ${tr(meta.label)}`}>
              S
            </button>
          </div>
        )
      })}
      <div className="mx-presets">
        <button onClick={() => onChange({ ...mix, muted: [], solo: [], vols: {} })}>{tr('Tutte')}</button>
        {song.stems.includes('vocals') && <button onClick={() => onChange({ ...mix, muted: ['vocals'], solo: [] })}>{tr('Senza voce')}</button>}
      </div>
    </div>
  )
}

/** the speed as a bar to drag (50–150%): the engine hears it at most every 120 ms while you drag,
   it snaps to 100% near it, and "100%" brings it back */
function SpeedSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [v, setV] = useState(value)
  const dragging = useRef(false)
  const last = useRef(0)
  useEffect(() => {
    if (!dragging.current) setV(value)
  }, [value])
  const snap = (x: number) => (Math.abs(x - 1) < 0.025 ? 1 : Math.round(x * 100) / 100)
  const apply = (x: number, now = false) => {
    const y = snap(x)
    setV(y)
    const t = Date.now()
    if (now || t - last.current > 120) {
      last.current = t
      onChange(y)
    }
  }
  const done = () => {
    dragging.current = false
    onChange(v)
  }
  return (
    <div className="speed-row">
      <span className="speed-label">
        {tr('Velocità')} <b>{Math.round(v * 100)}%</b>
      </span>
      <input
        type="range"
        min={0.5}
        max={1.5}
        step={0.01}
        value={v}
        onPointerDown={() => (dragging.current = true)}
        onChange={(e) => apply(Number(e.target.value))}
        onPointerUp={done}
        onTouchEnd={done}
        onKeyUp={done}
        aria-label={tr('Velocità')}
      />
      <button className="speed-reset" disabled={v === 1} onClick={() => apply(1, true)} aria-label={tr('Velocità normale')}>
        100%
      </button>
    </div>
  )
}

/** where the song is, the A-B loop to practise a passage, play/pause */
export function PlayBar() {
  const pb = usePlayback()
  const [pos, setPos] = useState(0)
  const [a, setA] = useState<number | null>(null)
  const [b, setB] = useState<number | null>(null)
  const scrubbing = useRef(false)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      if (!scrubbing.current) setPos(pb.position())
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [pb])
  const ready = !pb.loading && !pb.error
  const loopOn = !!pb.loop
  return (
    <div className="playbar">
      <div className="seek">
        <span>{fmtTime(pos)}</span>
        <input
          type="range"
          min={0}
          max={pb.duration || 1}
          step={0.1}
          value={Math.min(pos, pb.duration)}
          disabled={!ready}
          onPointerDown={() => (scrubbing.current = true)}
          onChange={(e) => setPos(Number(e.target.value))}
          onPointerUp={(e) => {
            scrubbing.current = false
            pb.seek(Number((e.target as HTMLInputElement).value))
          }}
          aria-label={tr('Posizione')}
        />
        <span>-{fmtTime(Math.max(0, pb.duration - pos))}</span>
      </div>
      <div className="playbar-row">
        <button className={a !== null ? 'set' : ''} onClick={() => setA(pos)} disabled={!ready}>
          A {a !== null ? fmtTime(a) : ''}
        </button>
        <button className={b !== null ? 'set' : ''} onClick={() => setB(pos)} disabled={!ready}>
          B {b !== null ? fmtTime(b) : ''}
        </button>
        <button className={loopOn ? 'active' : ''} disabled={a === null || b === null || b <= a} onClick={() => pb.setLoop(loopOn ? null : { a: a!, b: b! })}>
          {tr('Loop')}
        </button>
        {(a !== null || b !== null) && (
          <button onClick={() => (pb.setLoop(null), setA(null), setB(null))} aria-label={tr('Cancella loop')}>
            <X />
          </button>
        )}
        <button className="pb-play" disabled={!ready && !pb.loading} onClick={pb.toggle} aria-label={pb.playing ? tr('Pausa') : tr('Play')}>
          {pb.loading ? <Spinner size={24} /> : pb.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </button>
      </div>
    </div>
  )
}
