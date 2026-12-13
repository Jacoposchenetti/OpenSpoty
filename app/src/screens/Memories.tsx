import { ChevronDown, ChevronLeft, ChevronRight, EllipsisVertical, EyeOff, MapPin, Pause, Play, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Sheet, useBackHandler } from '../components/ui'
import { localeTag, t } from '../lib/i18n'
import { nameParts } from '../lib/media'
import { fileUrl } from '../lib/storage'
import type { Song, SongPhoto } from '../lib/types'
import { usePlayback } from '../playback'
import { useStore } from '../store'

/* "I tuoi ricordi" (Home): every memory photo of every song, like an album to leaf
   through, oldest first; while you look at a photo its song plays in the background. */

/* ------------------------------------------------------------ shown on Home or not (⋮ of the section, Profilo) */

const HOME_KEY = 'stemkit:memories-home-hidden'
const homeSubs = new Set<() => void>()
let homeHidden = (() => {
  try {
    return localStorage.getItem(HOME_KEY) === '1'
  } catch {
    return false
  }
})()

export function setMemoriesOnHome(show: boolean) {
  homeHidden = !show
  try {
    localStorage.setItem(HOME_KEY, show ? '0' : '1')
  } catch {
    /* private mode */
  }
  homeSubs.forEach((f) => f())
}

export const useMemoriesOnHome = () =>
  useSyncExternalStore(
    (f) => (homeSubs.add(f), () => homeSubs.delete(f)),
    () => !homeHidden
  )

interface Memory {
  photo: SongPhoto
  song: Song
}

/** all the memories, oldest first */
function useMemories(): Memory[] {
  const store = useStore()
  return useMemo(
    () =>
      store.songs
        .flatMap((song) => (song.photos ?? []).map((photo) => ({ photo, song })))
        .sort((a, b) => a.photo.at - b.photo.at),
    [store.songs]
  )
}

export function MemoriesShelf() {
  const memories = useMemories()
  const onHome = useMemoriesOnHome()
  const [open, setOpen] = useState<number | null>(null)
  const [menu, setMenu] = useState(false)
  if (!memories.length || !onHome) return null
  // the shelf shows the latest ones
  const latest = memories.map((m, i) => ({ m, i })).reverse().slice(0, 12)
  return (
    <>
      <div className="q-head concerts-head">
        <span>{t('I tuoi ricordi')}</span>
        <span className="shelf-actions">
          <button className="link" onClick={() => setOpen(0)}>
            {t('Sfoglia l’album')}
          </button>
          <button className="icon-btn" onClick={() => setMenu(true)} aria-label={t('Opzioni dei ricordi')}>
            <EllipsisVertical />
          </button>
        </span>
      </div>
      {menu && (
        <Sheet title={t('I tuoi ricordi')} onClose={() => setMenu(false)}>
          <button onClick={() => (setMemoriesOnHome(false), setMenu(false))}>
            <EyeOff /> {t('Nascondi dalla Home')}
            <small className="muted block">{t('Lo rimetti dal Profilo.')}</small>
          </button>
        </Sheet>
      )}
      <div className="recent">
        {latest.map(({ m, i }) => (
          <button key={m.photo.file} className="recent-item" onClick={() => setOpen(i)}>
            <img className="thumb memory-thumb" src={fileUrl(m.photo.file) ?? ''} alt="" loading="lazy" style={{ width: 96, height: 128 }} />
            <span className="recent-title">{nameParts(m.song.title).name}</span>
            <span className="recent-artist">{new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(m.photo.at))}</span>
          </button>
        ))}
      </div>
      {open !== null && createPortal(<MemoriesAlbum memories={memories} start={open} onClose={() => setOpen(null)} />, document.body)}
    </>
  )
}

const SLIDE_MS = 7000

function MemoriesAlbum({ memories, start, onClose }: { memories: Memory[]; start: number; onClose: () => void }) {
  useBackHandler(onClose)
  const playback = usePlayback()
  const pages = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(start)
  const [sound, setSound] = useState(true)
  const [auto, setAuto] = useState(false)
  const when = new Intl.DateTimeFormat(localeTag(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const m = memories[Math.min(i, memories.length - 1)]

  // open on the photo tapped
  useEffect(() => {
    const el = pages.current
    if (el) el.scrollLeft = start * el.clientWidth
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // which page is showing
  const onScroll = () => {
    const el = pages.current
    if (!el || !el.clientWidth) return
    const k = Math.round(el.scrollLeft / el.clientWidth)
    if (k !== i && k >= 0 && k < memories.length) setI(k)
  }
  const go = (k: number) => {
    const el = pages.current
    if (!el) return
    const n = (k + memories.length) % memories.length
    el.scrollTo({ left: n * el.clientWidth, behavior: Math.abs(n - i) > 1 ? 'auto' : 'smooth' })
  }

  // the song of the photo in the background (once the page settles; the same song keeps going)
  const songId = m?.song.id
  useEffect(() => {
    if (!sound || !songId) return
    const t0 = window.setTimeout(() => {
      if (playback.now?.songId !== songId) playback.playSong(songId)
      else if (!playback.playing) playback.toggle()
    }, 500)
    return () => clearTimeout(t0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songId, sound])

  // slideshow
  useEffect(() => {
    if (!auto) return
    const t0 = window.setTimeout(() => go(i + 1), SLIDE_MS)
    return () => clearTimeout(t0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, i])

  const toggleSound = () => {
    if (sound && playback.playing) playback.toggle()
    setSound(!sound)
  }

  if (!m) return null
  const { name, artist } = nameParts(m.song.title)
  return (
    <div className="memories">
      <header className="lyrics-full-head">
        <button className="icon-btn" onClick={onClose} aria-label={t('Chiudi')}>
          <ChevronDown />
        </button>
        <span>
          <b>{t('I tuoi ricordi')}</b>
          <small>{t('{i} di {n}', { i: i + 1, n: memories.length })}</small>
        </span>
        <button className="icon-btn" onClick={toggleSound} aria-label={sound ? t('Senza musica') : t('Con la musica')}>
          {sound ? <Volume2 /> : <VolumeX />}
        </button>
      </header>
      <div className="memories-pages" ref={pages} onScroll={onScroll}>
        {memories.map((x, k) => (
          <div key={x.photo.file} className="memories-page">
            {Math.abs(k - i) <= 2 ? <img src={fileUrl(x.photo.file) ?? ''} alt="" draggable={false} /> : <span className="memories-ph" />}
          </div>
        ))}
      </div>
      <footer className="memories-info">
        <span className="memories-song">
          <b>{name}</b>
          {artist && <small>{artist}</small>}
        </span>
        <span className="memories-date">{when.format(new Date(m.photo.at))}</span>
        {m.photo.place?.name && (
          <span className="memories-place">
            <MapPin /> {m.photo.place.name}
          </span>
        )}
        {m.photo.note && <p className="memories-note">{m.photo.note}</p>}
        <div className="memories-nav">
          <button className="icon-btn" onClick={() => go(i - 1)} aria-label={t('Precedente')}>
            <ChevronLeft />
          </button>
          <button className="icon-btn memories-auto" onClick={() => setAuto(!auto)} aria-label={auto ? t('Ferma la presentazione') : t('Presentazione')}>
            {auto ? <Pause /> : <Play />}
          </button>
          <button className="icon-btn" onClick={() => go(i + 1)} aria-label={t('Successiva')}>
            <ChevronRight />
          </button>
        </div>
      </footer>
    </div>
  )
}
