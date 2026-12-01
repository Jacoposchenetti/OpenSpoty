import { ChevronDown, ListMusic, Play, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { SongThumb, useBackHandler } from '../components/ui'
import { localeTag, t } from '../lib/i18n'
import { nameParts } from '../lib/media'
import { markWrappedMade, playlistSongs, wrappedMade, wrappedPreview, wrappedReady, wrappedSource, wrappedYears, yearStats, type YearStats } from '../lib/wrapped'
import { usePlayback } from '../playback'
import { useStore } from '../store'

/* Home: "Il tuo 2026" (and the years before), out in the last week of December.
   Each opens the year's summary; the year's top songs are also a playlist. */

const HUES = [265, 330, 18, 150, 200, 45]
const hue = (year: number) => HUES[year % HUES.length]

export function WrappedShelf() {
  const store = useStore()
  const [open, setOpen] = useState<number | null>(null)
  const years = useMemo(() => wrappedYears(), [])
  const stats = useMemo(() => (store.ready ? years.map((y) => yearStats(y, store.allSongs)) : []), [years, store.ready]) // eslint-disable-line react-hooks/exhaustive-deps

  // the year's playlist: made once when the summary comes out, kept up to date until the 31st
  useEffect(() => {
    if (!store.ready) return
    const made = wrappedMade()
    const now = new Date()
    for (const s of stats) {
      if (wrappedPreview() && s.year === now.getFullYear() && !(now.getMonth() === 11 && now.getDate() >= 25)) continue
      const songs = playlistSongs(s)
      if (!songs.length) continue
      const exists = store.playlists.some((p) => p.source === wrappedSource(s.year))
      const stillGoing = s.year === now.getFullYear() && wrappedReady(s.year, now)
      if (!made.includes(s.year) || (exists && stillGoing)) {
        store.saveAppPlaylist(wrappedSource(s.year), t('Il tuo {year}', { year: s.year }), songs)
        markWrappedMade(s.year)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats, store.ready])

  const shown = stats.filter((s) => s.plays > 0)
  if (!shown.length) return null
  const current = open !== null ? shown.find((s) => s.year === open) : undefined
  return (
    <>
      <div className="q-head">{t('Il tuo anno in musica')}</div>
      <div className="recent">
        {shown.map((s) => (
          <button key={s.year} className="wrapped-card" style={{ ['--h' as string]: hue(s.year) }} onClick={() => setOpen(s.year)}>
            <Sparkles />
            <span className="wrapped-card-year">{s.year}</span>
            <span className="wrapped-card-title">{t('Il tuo {year}', { year: s.year })}</span>
            <span className="wrapped-card-sub">{t('{n} minuti di musica', { n: s.minutes.toLocaleString(localeTag()) })}</span>
          </button>
        ))}
      </div>
      {current && createPortal(<WrappedView stats={current} onClose={() => setOpen(null)} />, document.body)}
    </>
  )
}

function WrappedView({ stats, onClose }: { stats: YearStats; onClose: () => void }) {
  useBackHandler(onClose)
  const store = useStore()
  const playback = usePlayback()
  const name = t('Il tuo {year}', { year: stats.year })
  const playlist = store.playlists.find((p) => p.source === wrappedSource(stats.year))
  const topSongs = stats.songs.slice(0, 5)
  const topArtists = stats.artists.slice(0, 5)
  const best = stats.artists[0]
  const day = stats.topDay ? new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'long' }).format(new Date(stats.topDay.date)) : ''
  const play = () => {
    if (!playlist?.songIds.length) return
    playback.playList(playlist.songIds, 0, playlist.name)
    onClose()
  }
  const openList = () => {
    if (!playlist) return
    onClose()
    store.setLibView(playlist.id)
    store.setTab('library')
  }
  return (
    <div className="wrapped" style={{ ['--h' as string]: hue(stats.year) }}>
      <header className="lyrics-full-head">
        <button className="icon-btn" onClick={onClose} aria-label={t('Chiudi')}>
          <ChevronDown />
        </button>
        <span>
          <b>{name}</b>
        </span>
        <span style={{ width: 44 }} />
      </header>
      <div className="wrapped-body">
        <section className="wrapped-hero">
          <span className="wrapped-year">{stats.year}</span>
          <span className="wrapped-big">{stats.minutes.toLocaleString(localeTag())}</span>
          <span className="wrapped-label">{t('minuti di musica ascoltati')}</span>
          <span className="wrapped-facts">
            {t('{plays} ascolti · {songs} brani · {artists} artisti', {
              plays: stats.plays.toLocaleString(localeTag()),
              songs: stats.distinctSongs.toLocaleString(localeTag()),
              artists: stats.distinctArtists.toLocaleString(localeTag())
            })}
          </span>
        </section>

        {best && (
          <section className="wrapped-section">
            <span className="wrapped-kicker">{t('Il tuo artista dell’anno')}</span>
            <button className="wrapped-best" onClick={() => best.uri && (onClose(), store.openPage({ kind: 'artist', uri: best.uri, name: best.name }))}>
              {best.name}
            </button>
            <span className="wrapped-label">{t('{n} ascolti', { n: best.plays })}</span>
          </section>
        )}

        <section className="wrapped-section">
          <span className="wrapped-kicker">{t('I brani che hai ascoltato di più')}</span>
          <ol className="wrapped-list">
            {topSongs.map((s, i) => (
              <li key={s.id}>
                <span className="wrapped-rank">{i + 1}</span>
                {s.song ? <SongThumb song={store.getSong(s.id) ?? s.song} size={48} /> : <span className="thumb ph" style={{ width: 48, height: 48 }} />}
                <span className="wrapped-what">
                  <b>{nameParts(s.title).name}</b>
                  <small>{nameParts(s.title).artist}</small>
                </span>
                <span className="wrapped-n">{s.plays}×</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="wrapped-section">
          <span className="wrapped-kicker">{t('I tuoi artisti più ascoltati')}</span>
          <ol className="wrapped-list">
            {topArtists.map((a, i) => (
              <li key={a.name}>
                <span className="wrapped-rank">{i + 1}</span>
                <span className="wrapped-what">
                  <b>{a.name}</b>
                </span>
                <span className="wrapped-n">{a.plays}×</span>
              </li>
            ))}
          </ol>
        </section>

        {stats.topDay && stats.topDay.plays > 1 && (
          <section className="wrapped-section">
            <span className="wrapped-kicker">{t('Il giorno in cui hai ascoltato più musica')}</span>
            <span className="wrapped-best">{day}</span>
            <span className="wrapped-label">{t('{n} ascolti', { n: stats.topDay.plays })}</span>
          </section>
        )}

        {playlist && (
          <section className="wrapped-section wrapped-actions">
            <span className="wrapped-kicker">{t('La playlist del tuo anno')}</span>
            <span className="wrapped-label">{t('«{name}»: i tuoi {n} brani più ascoltati, nella Libreria.', { name: playlist.name, n: playlist.songIds.length })}</span>
            <button className="primary" onClick={play}>
              <Play /> {t('Ascolta «{name}»', { name: playlist.name })}
            </button>
            <button onClick={openList}>
              <ListMusic /> {t('Apri la playlist')}
            </button>
          </section>
        )}
      </div>
    </div>
  )
}
