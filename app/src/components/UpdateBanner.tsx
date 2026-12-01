import { CircleArrowUp, X } from 'lucide-react'
import { App as CapApp } from '@capacitor/app'
import { useEffect, useState } from 'react'
import { errMsg } from '../lib/format'
import { t } from '../lib/i18n'
import { isNative, StemKitNative } from '../lib/native'
import { checkUpdate, type Update } from '../lib/update'
import { Spinner } from './ui'

/** a bar at the top when GitHub has a newer OpenSpoty: one tap downloads and installs it */
export function UpdateBanner() {
  const [up, setUp] = useState<Update | null>(null)
  const [pct, setPct] = useState<number | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [hidden, setHidden] = useState(false)
  // at start, and again whenever you come back to the app (it can stay open for days)
  useEffect(() => {
    const check = () => void checkUpdate().then(setUp).catch(() => undefined)
    const t = setTimeout(check, 3000)
    const onShow = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onShow)
    const h = isNative ? CapApp.addListener('resume', check) : null
    return () => {
      clearTimeout(t)
      document.removeEventListener('visibilitychange', onShow)
      void h?.then((x) => x.remove())
    }
  }, [])
  if (!up || hidden) return null
  /** Windows: the bridge downloads the new package, then swaps it and restarts the app */
  const installPc = async () => {
    setMsg(null)
    setPct(0)
    try {
      const res = await fetch('/api/pc/update', { method: 'POST', body: JSON.stringify({ url: up.url }) })
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `Errore ${res.status}`)
      for (;;) {
        await new Promise((r) => setTimeout(r, 700))
        const s = (await (await fetch('/api/pc/update')).json()) as { state: string; pct: number; error: string }
        if (s.state === 'failed') throw new Error(s.error)
        setPct(s.pct)
        if (s.state === 'restarting') {
          setMsg(t('Riavvio OpenSpoty…'))
          return
        }
      }
    } catch (e) {
      setMsg(errMsg(e))
      setPct(null)
    }
  }
  const install = async () => {
    if (!isNative) return installPc()
    setMsg(null)
    setPct(0)
    const h = StemKitNative.addListener('transfer', (e) => e.id === 'update' && setPct(e.pct))
    try {
      const r = await StemKitNative.installUpdate({ url: up.url })
      if (r.needsPermission) setMsg(t('Consenti "Installa app sconosciute" a OpenSpoty, poi torna qui e tocca di nuovo Aggiorna.'))
    } catch (e) {
      setMsg(errMsg(e))
    } finally {
      void h.then((x) => x.remove())
      setPct(null)
    }
  }
  return (
    <div className="update-banner">
      <CircleArrowUp />
      <span className="update-text">
        <b>{t('Aggiornamento disponibile')}</b>
        <span className="muted small">
          OpenSpoty {up.version}
          {msg ? ` · ${msg}` : ''}
        </span>
      </span>
      <button className="primary small" disabled={pct !== null} onClick={() => void install()}>
        {pct !== null ? (
          <>
            <Spinner size={14} /> {pct}%
          </>
        ) : (
          t('Aggiorna')
        )}
      </button>
      <button className="icon-btn" onClick={() => setHidden(true)} aria-label={t('Più tardi')}>
        <X />
      </button>
    </div>
  )
}
