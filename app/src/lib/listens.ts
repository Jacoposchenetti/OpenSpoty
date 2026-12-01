import { artistOf } from './media'
import type { Song } from './types'

/* What you listened to lately (any song, also the ones only streamed from
   Cerca): one line per play, kept a bit more than a year (the concerts' "artists
   you might like" look at the year; "Cerca" builds its suggestions mostly from the
   last week; "Il tuo <anno>" counts the plays of the whole year).
   Each song heard is also remembered (title, cover, artists), so the year's
   summary can play again the songs only streamed and never saved. */

export interface Listen {
  at: number
  title: string
  id?: string // since 1.16: older plays only have the title
}

/** a song heard, enough to play it again */
export type Heard = Pick<Song, 'id' | 'title' | 'duration' | 'art' | 'artists' | 'artistUri' | 'albumUri' | 'spotifyUri'>

const KEY = 'stemkit:listens'
const HEARD_KEY = 'stemkit:heard'
const KEEP = 400 * 86400_000

export function loadListens(): Listen[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Listen[]
  } catch {
    return []
  }
}

export function loadHeard(): Record<string, Heard> {
  try {
    return JSON.parse(localStorage.getItem(HEARD_KEY) ?? '{}') as Record<string, Heard>
  } catch {
    return {}
  }
}

export function logListen(song: Pick<Song, 'id' | 'title'> & Partial<Song>) {
  const now = Date.now()
  const all = loadListens().filter((l) => now - l.at < KEEP)
  const last = all[all.length - 1]
  // the same song shown again (engine handing it back, a restart): one play
  if (last && last.title === song.title && now - last.at < 90_000) return
  all.push({ at: now, title: song.title, id: song.id })
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* storage full or private mode: suggestions fall back to the library */
  }
  try {
    const heard = loadHeard()
    if (!heard[song.id]) {
      // the remote cover (a local one may be a file of a song since removed)
      heard[song.id] = {
        id: song.id,
        title: song.title,
        duration: song.duration ?? 0,
        art: song.art,
        artists: song.artists?.slice(0, 3),
        artistUri: song.artistUri,
        albumUri: song.albumUri,
        spotifyUri: song.spotifyUri
      }
      localStorage.setItem(HEARD_KEY, JSON.stringify(heard))
    }
  } catch {
    /* full */
  }
}

/** plays per artist in the last `days` (main artist of each song) */
export function recentArtists(days = 7): Map<string, number> {
  const from = Date.now() - days * 86400_000
  const out = new Map<string, number>()
  for (const l of loadListens()) {
    if (l.at < from) continue
    const a = artistOf(l.title).split(/,| feat\.| ft\.| & /i)[0].trim()
    if (a) out.set(a, (out.get(a) ?? 0) + 1)
  }
  return out
}
