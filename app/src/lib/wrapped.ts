import { loadHistory } from './history'
import { loadHeard, loadListens, type Heard } from './listens'
import { artistOf } from './media'
import type { Song } from './types'

/* "Il tuo <anno>", like Spotify Wrapped: the songs and artists you played most in
   a year. It comes out in the last week of December (from the 25th) and stays: the
   summary on Home and a playlist of the year's top songs in the library. */

export const TOP_SONGS = 50

export interface YearSong {
  id: string
  title: string
  plays: number
  song?: Song | Heard
}

export interface YearStats {
  year: number
  plays: number
  minutes: number
  songs: YearSong[] // most played first
  artists: Array<{ name: string; plays: number; uri?: string }>
  distinctSongs: number
  distinctArtists: number
  topDay?: { date: number; plays: number }
}

/** the year's summary is out: a past year, or this one from 25 December */
export function wrappedReady(year: number, now = new Date()): boolean {
  if (year < now.getFullYear()) return true
  return (year === now.getFullYear() && now.getMonth() === 11 && now.getDate() >= 25) || (year === now.getFullYear() && wrappedPreview())
}

/** for testing before the 25th (set by hand in the WebView): the summary shows, its playlist isn't made */
export function wrappedPreview(): boolean {
  try {
    return localStorage.getItem('stemkit:wrapped-preview') === '1'
  } catch {
    return false
  }
}

/** the years with a summary out, newest first */
export function wrappedYears(now = new Date()): number[] {
  const years = new Set(loadListens().map((l) => new Date(l.at).getFullYear()))
  return [...years].filter((y) => wrappedReady(y, now)).sort((a, b) => b - a)
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
const mainArtist = (title: string) => artistOf(title).split(/,| feat\.| ft\.| & /i)[0].trim()

/** the year's numbers; `known` are the songs the app has (library, heard this session) */
export function yearStats(year: number, known: Song[]): YearStats {
  const heard = loadHeard()
  const byId = new Map<string, Song | Heard>(Object.values(heard).map((h) => [h.id, h]))
  for (const h of loadHistory()) if (!h.episode) byId.set(h.id, h)
  for (const s of known) byId.set(s.id, s)
  // plays from before 1.16 only have the title: found again by it
  const byTitle = new Map<string, Song | Heard>()
  for (const s of byId.values()) if (!byTitle.has(fold(s.title))) byTitle.set(fold(s.title), s)

  const from = new Date(year, 0, 1).getTime()
  const to = new Date(year + 1, 0, 1).getTime()
  const songs = new Map<string, YearSong>()
  const artists = new Map<string, { name: string; plays: number; uri?: string }>()
  const days = new Map<number, number>()
  let plays = 0
  let seconds = 0
  for (const l of loadListens()) {
    if (l.at < from || l.at >= to) continue
    plays++
    const song = (l.id && byId.get(l.id)) || byTitle.get(fold(l.title))
    const id = song?.id ?? l.id ?? `title:${fold(l.title)}`
    const cur = songs.get(id) ?? { id, title: song?.title ?? l.title, plays: 0, song }
    cur.plays++
    songs.set(id, cur)
    seconds += song?.duration && song.duration > 30 ? song.duration : 200
    const name = song?.artists?.[0]?.name ?? mainArtist(l.title)
    if (name) {
      const a = artists.get(fold(name)) ?? { name, plays: 0, uri: song?.artists?.[0]?.uri ?? song?.artistUri }
      a.plays++
      artists.set(fold(name), a)
    }
    const day = new Date(l.at)
    const key = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
    days.set(key, (days.get(key) ?? 0) + 1)
  }
  const top = [...days.entries()].sort((a, b) => b[1] - a[1])[0]
  return {
    year,
    plays,
    minutes: Math.round(seconds / 60),
    songs: [...songs.values()].sort((a, b) => b.plays - a.plays),
    artists: [...artists.values()].sort((a, b) => b.plays - a.plays),
    distinctSongs: songs.size,
    distinctArtists: artists.size,
    topDay: top ? { date: top[0], plays: top[1] } : undefined
  }
}

/* ------------------------------------------------------------ the year's playlist */

const MADE_KEY = 'stemkit:wrapped-made'

/** the years whose playlist was made once (deleted by you: not made again) */
export function wrappedMade(): number[] {
  try {
    return JSON.parse(localStorage.getItem(MADE_KEY) ?? '[]') as number[]
  } catch {
    return []
  }
}

export function markWrappedMade(year: number) {
  try {
    localStorage.setItem(MADE_KEY, JSON.stringify([...new Set([...wrappedMade(), year])]))
  } catch {
    /* private mode */
  }
}

export const wrappedSource = (year: number) => `wrapped:${year}`

/** the playable songs of the year's playlist, most played first */
export function playlistSongs(stats: YearStats): Song[] {
  return stats.songs
    .filter((s) => s.song && !s.id.startsWith('title:'))
    .slice(0, TOP_SONGS)
    .map((s) => {
      const x = s.song!
      return 'stems' in x ? x : ({ ...x, stems: [], files: {}, source: 'device', addedAt: Date.now() } as Song)
    })
}
