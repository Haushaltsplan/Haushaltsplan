'use client'

import { startTransition, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import toast from 'react-hot-toast'
import { appConfirm } from '@/components/app-confirm'
import {
  PageChrome,
  PageHero,
  PageSection,
  PageSectionPanel,
  PageSubTabs,
  ResponsiveTableWrap,
  pageContainerWideClass,
} from '@/components/page-shell'
import {
  appCardClass,
  appDataTableClass,
  appEmptyClass,
  appGhostBtnClass,
  appInputClass,
  appKpiCardClass,
  appLabelClass,
  appLoadingClass,
  appSecondaryBtnClass,
} from '@/lib/app-ui'
import {
  berechneDowntimeSekunden,
  erzeugeDowntimeCsv,
  formatiereDauer,
  type ShopDowntimeEintrag,
  type ShopEintrag,
  type ShopUeberwachungAnsicht,
} from '@/lib/shop-ueberwachung/types'

type SubTabId = 'uebersicht' | 'downtimes' | 'verwalten'
type DowntimeStatusFilter = 'alle' | 'laufend' | 'beendet'

type ApiAntwort = {
  ok: boolean
  fehler?: string
  migrationFehlt?: boolean
  shops?: ShopEintrag[]
  downtimes?: ShopDowntimeEintrag[]
  zusammenfassung?: ShopUeberwachungAnsicht['zusammenfassung']
  geprueft?: number
  online?: number
  offline?: number
  neueDowntimes?: number
  beendeteDowntimes?: number
  ansicht?: ShopUeberwachungAnsicht
}

const INTERVALL_STORAGE_KEY = 'omnia:shop-ueberwachung-intervall-ms'
const STANDARD_INTERVALL_MS = 300_000

const INTERVALL_OPTIONEN = [
  { label: 'Auto-Check: Aus', ms: 0 },
  { label: 'Auto-Check: 1 Min.', ms: 60_000 },
  { label: 'Auto-Check: 5 Min.', ms: 300_000 },
  { label: 'Auto-Check: 15 Min.', ms: 900_000 },
] as const

const TABS = [
  { id: 'uebersicht' as const, label: 'Übersicht', shortLabel: 'Übersicht', accent: 'emerald' as const },
  { id: 'downtimes' as const, label: 'Downtime-Protokoll', shortLabel: 'Downtimes', accent: 'teal' as const },
  { id: 'verwalten' as const, label: 'Shops verwalten', shortLabel: 'Verwalten', accent: 'sky' as const },
]

function formatiereDatumZeit(iso: string | null): string {
  if (!iso) return '—'
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return '—'
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(ms))
}

function formatiereUhrzeitKurz(iso: string | null): string {
  if (!iso) return 'Noch nie'
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return '—'
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(ms))
}

function domainAusUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function aktuellesDatetimeLocal(): string {
  const jetzt = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${jetzt.getFullYear()}-${pad(jetzt.getMonth() + 1)}-${pad(jetzt.getDate())}T${pad(jetzt.getHours())}:${pad(jetzt.getMinutes())}`
}

function extrahiereAnsicht(json: ApiAntwort): ShopUeberwachungAnsicht | null {
  if (json.ansicht) return json.ansicht
  if (json.shops && json.downtimes && json.zusammenfassung) {
    return {
      shops: json.shops,
      downtimes: json.downtimes,
      zusammenfassung: json.zusammenfassung,
    }
  }
  return null
}

function ShopStatusBadge({ shop }: { shop: ShopEintrag }) {
  if (!shop.aktiv) {
    return (
      <span className="inline-flex items-center rounded-full border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--app-text-muted)]">
        Pausiert
      </span>
    )
  }
  if (shop.aktuellerStatus === 'offline') {
    return (
      <span className="inline-flex items-center rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-400">
        Offline
      </span>
    )
  }
  if (shop.aktuellerStatus === 'online' && shop.botSchutz) {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-400">
        Online · Bot-Schutz
      </span>
    )
  }
  if (shop.aktuellerStatus === 'online') {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
        Online
      </span>
    )
  }
  return (
    <span className="inline-flex items-center rounded-full border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--app-text-muted)]">
      Unbekannt
    </span>
  )
}

function StatusPunkt({ shop }: { shop: ShopEintrag }) {
  if (!shop.aktiv || shop.aktuellerStatus === 'unbekannt') {
    return <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-slate-400/70" aria-hidden />
  }
  if (shop.aktuellerStatus === 'offline') {
    return (
      <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden>
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
      </span>
    )
  }
  return <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500 shadow-[0_0_8px_rgb(16_185_129/0.5)]" aria-hidden />
}

export function ShopUeberwachungClient() {
  const [ansicht, setAnsicht] = useState<ShopUeberwachungAnsicht | null>(null)
  const [laden, setLaden] = useState(true)
  const [fehler, setFehler] = useState<string | null>(null)
  const [migrationFehlt, setMigrationFehlt] = useState(false)
  const [tab, setTab] = useState<SubTabId>('uebersicht')

  const [pruefeAlle, setPruefeAlle] = useState(false)
  const [pruefeShopId, setPruefeShopId] = useState<string | null>(null)
  const pruefungLaeuftRef = useRef(false)

  const [intervallMs, setIntervallMs] = useState<number>(STANDARD_INTERVALL_MS)
  const [naechsterCheckMs, setNaechsterCheckMs] = useState<number | null>(() => Date.now() + STANDARD_INTERVALL_MS)
  const [jetztMs, setJetztMs] = useState<number>(() => Date.now())

  // Filter im Downtime-Protokoll
  const [filterShopId, setFilterShopId] = useState<string>('alle')
  const [filterStatus, setFilterStatus] = useState<DowntimeStatusFilter>('alle')
  const [manuellOffen, setManuellOffen] = useState(false)
  const [manuellShopId, setManuellShopId] = useState('')
  const [manuellStart, setManuellStart] = useState(() => aktuellesDatetimeLocal())
  const [manuellEnde, setManuellEnde] = useState('')
  const [manuellUrsache, setManuellUrsache] = useState('')
  const [manuellNotiz, setManuellNotiz] = useState('')
  const [speichertManuell, setSpeichertManuell] = useState(false)
  const [notizEntwuerfe, setNotizEntwuerfe] = useState<Record<string, string>>({})
  const [speichertDowntimeId, setSpeichertDowntimeId] = useState<string | null>(null)

  // Shops verwalten
  const [neuerName, setNeuerName] = useState('')
  const [neueUrl, setNeueUrl] = useState('')
  const [legtAn, setLegtAn] = useState(false)
  const [editShopId, setEditShopId] = useState<string | null>(null)
  const [editShopName, setEditShopName] = useState('')
  const [editShopUrl, setEditShopUrl] = useState('')
  const [speichertShopId, setSpeichertShopId] = useState<string | null>(null)

  useEffect(() => {
    try {
      const gespeichert = localStorage.getItem(INTERVALL_STORAGE_KEY)
      if (gespeichert !== null) {
        const zahl = Number(gespeichert)
        if (INTERVALL_OPTIONEN.some((o) => o.ms === zahl)) {
          startTransition(() => {
            setIntervallMs(zahl)
            setNaechsterCheckMs(zahl > 0 ? Date.now() + zahl : null)
          })
        }
      }
    } catch {
      /* ignore */
    }
  }, [])

  const aendereIntervall = useCallback((ms: number) => {
    setIntervallMs(ms)
    setNaechsterCheckMs(ms > 0 ? Date.now() + ms : null)
    try {
      localStorage.setItem(INTERVALL_STORAGE_KEY, String(ms))
    } catch {
      /* ignore */
    }
  }, [])

  const ladeAnsicht = useCallback(async () => {
    try {
      const res = await fetch('/api/shop-ueberwachung', { cache: 'no-store' })
      const json = (await res.json()) as ApiAntwort
      if (!res.ok || !json.ok) {
        setMigrationFehlt(Boolean(json.migrationFehlt))
        setFehler(json.fehler || 'Daten konnten nicht geladen werden.')
        return
      }
      setFehler(null)
      setMigrationFehlt(false)
      const daten = extrahiereAnsicht(json)
      if (daten) {
        setAnsicht(daten)
        setManuellShopId((prev) => prev || daten.shops[0]?.id || '')
      }
    } catch {
      setFehler('Verbindung zur Shopüberwachung-API fehlgeschlagen.')
    } finally {
      setLaden(false)
    }
  }, [])

  useEffect(() => {
    let aktiv = true
    fetch('/api/shop-ueberwachung', { cache: 'no-store' })
      .then(async (res) => {
        const json = (await res.json()) as ApiAntwort
        if (!aktiv) return
        if (!res.ok || !json.ok) {
          setMigrationFehlt(Boolean(json.migrationFehlt))
          setFehler(json.fehler || 'Daten konnten nicht geladen werden.')
          return
        }
        setFehler(null)
        setMigrationFehlt(false)
        const daten = extrahiereAnsicht(json)
        if (daten) {
          setAnsicht(daten)
          setManuellShopId((prev) => prev || daten.shops[0]?.id || '')
        }
      })
      .catch(() => {
        if (aktiv) setFehler('Verbindung zur Shopüberwachung-API fehlgeschlagen.')
      })
      .finally(() => {
        if (aktiv) setLaden(false)
      })
    return () => {
      aktiv = false
    }
  }, [])

  const starteCheck = useCallback(
    async (optionen?: { shopId?: string; still?: boolean }) => {
      if (pruefungLaeuftRef.current) return
      pruefungLaeuftRef.current = true
      if (optionen?.shopId) setPruefeShopId(optionen.shopId)
      else setPruefeAlle(true)

      try {
        const res = await fetch('/api/shop-ueberwachung', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            aktion: 'pruefen',
            ...(optionen?.shopId ? { shopId: optionen.shopId } : {}),
          }),
        })
        const json = (await res.json()) as ApiAntwort
        if (!res.ok || !json.ok) {
          setMigrationFehlt(Boolean(json.migrationFehlt))
          if (!optionen?.still) toast.error(json.fehler || 'Prüfung fehlgeschlagen.')
          return
        }
        setMigrationFehlt(false)
        setFehler(null)
        const daten = extrahiereAnsicht(json)
        if (daten) setAnsicht(daten)

        if (!optionen?.still) {
          const offline = json.offline ?? 0
          const geprueft = json.geprueft ?? 0
          if (offline > 0) {
            toast.error(`${offline} von ${geprueft} Shop(s) aktuell nicht erreichbar!`)
          } else {
            toast.success(`${geprueft} Shop(s) geprüft — alle erreichbar.`)
          }
        } else if ((json.neueDowntimes ?? 0) > 0) {
          toast.error(`${json.neueDowntimes} neue Downtime(s) erkannt!`)
        }
      } catch {
        if (!optionen?.still) toast.error('Netzwerkfehler beim Prüfen der Shops.')
      } finally {
        pruefungLaeuftRef.current = false
        setPruefeAlle(false)
        setPruefeShopId(null)
        if (intervallMs > 0) {
          setNaechsterCheckMs(Date.now() + intervallMs)
        }
      }
    },
    [intervallMs],
  )

  // Sekundentakt für Live-Dauer laufender Downtimes + Auto-Check-Countdown
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now()
      setJetztMs(now)
      if (
        intervallMs > 0 &&
        !migrationFehlt &&
        naechsterCheckMs !== null &&
        now >= naechsterCheckMs &&
        document.visibilityState === 'visible' &&
        !pruefungLaeuftRef.current
      ) {
        void starteCheck({ still: true })
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [intervallMs, migrationFehlt, naechsterCheckMs, starteCheck])

  const offeneShops = useMemo(
    () => (ansicht?.shops ?? []).filter((s) => s.aktiv && s.aktuellerStatus === 'offline'),
    [ansicht],
  )

  const gefilterteDowntimes = useMemo(() => {
    const liste = ansicht?.downtimes ?? []
    return liste.filter((d) => {
      if (filterShopId !== 'alle' && d.shopId !== filterShopId) return false
      if (filterStatus === 'laufend' && d.beendetAm !== null) return false
      if (filterStatus === 'beendet' && d.beendetAm === null) return false
      return true
    })
  }, [ansicht, filterShopId, filterStatus])

  const letzteFuenfDowntimes = useMemo(() => (ansicht?.downtimes ?? []).slice(0, 5), [ansicht])

  const countdownText = useMemo(() => {
    if (intervallMs <= 0 || naechsterCheckMs === null) return null
    const restSek = Math.max(0, Math.ceil((naechsterCheckMs - jetztMs) / 1000))
    return formatiereDauer(restSek)
  }, [intervallMs, naechsterCheckMs, jetztMs])

  const exportiereCsv = () => {
    if (!gefilterteDowntimes.length) {
      toast.error('Keine Downtimes zum Exportieren vorhanden.')
      return
    }
    const csv = erzeugeDowntimeCsv(gefilterteDowntimes, jetztMs)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `shop-downtimes-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    toast.success('CSV exportiert.')
  }

  const handleManuelleDowntime = async (e: FormEvent) => {
    e.preventDefault()
    if (!manuellShopId || !manuellStart) {
      toast.error('Bitte Shop und Beginn angeben.')
      return
    }
    setSpeichertManuell(true)
    try {
      const res = await fetch('/api/shop-ueberwachung', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aktion: 'downtime_manuell',
          shopId: manuellShopId,
          gestartetAm: new Date(manuellStart).toISOString(),
          beendetAm: manuellEnde ? new Date(manuellEnde).toISOString() : null,
          ursache: manuellUrsache || null,
          notiz: manuellNotiz || null,
        }),
      })
      const json = (await res.json()) as ApiAntwort
      if (!res.ok || !json.ok) {
        toast.error(json.fehler || 'Speichern fehlgeschlagen.')
        return
      }
      const daten = extrahiereAnsicht(json)
      if (daten) setAnsicht(daten)
      setManuellEnde('')
      setManuellUrsache('')
      setManuellNotiz('')
      setManuellOffen(false)
      toast.success('Downtime notiert.')
    } catch {
      toast.error('Fehler beim Speichern der Downtime.')
    } finally {
      setSpeichertManuell(false)
    }
  }

  const speichereDowntimeNotiz = async (d: ShopDowntimeEintrag) => {
    const wert = notizEntwuerfe[d.id] ?? d.notiz ?? ''
    setSpeichertDowntimeId(d.id)
    try {
      const res = await fetch('/api/shop-ueberwachung', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ typ: 'downtime', id: d.id, notiz: wert }),
      })
      const json = (await res.json()) as ApiAntwort
      if (!res.ok || !json.ok) {
        toast.error(json.fehler || 'Notiz konnte nicht gespeichert werden.')
        return
      }
      const daten = extrahiereAnsicht(json)
      if (daten) setAnsicht(daten)
      toast.success('Notiz gespeichert.')
    } catch {
      toast.error('Netzwerkfehler beim Speichern.')
    } finally {
      setSpeichertDowntimeId(null)
    }
  }

  const beendeDowntimeJetzt = async (d: ShopDowntimeEintrag) => {
    setSpeichertDowntimeId(d.id)
    try {
      const res = await fetch('/api/shop-ueberwachung', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ typ: 'downtime', id: d.id, beendetAm: new Date().toISOString() }),
      })
      const json = (await res.json()) as ApiAntwort
      if (!res.ok || !json.ok) {
        toast.error(json.fehler || 'Downtime konnte nicht beendet werden.')
        return
      }
      const daten = extrahiereAnsicht(json)
      if (daten) setAnsicht(daten)
      toast.success('Downtime als beendet markiert.')
    } catch {
      toast.error('Netzwerkfehler.')
    } finally {
      setSpeichertDowntimeId(null)
    }
  }

  const loescheDowntimeEintrag = async (d: ShopDowntimeEintrag) => {
    const ok = await appConfirm({
      title: 'Downtime-Eintrag löschen?',
      message: `${d.shopName} vom ${formatiereDatumZeit(d.gestartetAm)} wird dauerhaft entfernt.`,
      confirmLabel: 'Löschen',
      danger: true,
    })
    if (!ok) return
    try {
      const res = await fetch(`/api/shop-ueberwachung?typ=downtime&id=${encodeURIComponent(d.id)}`, {
        method: 'DELETE',
      })
      const json = (await res.json()) as ApiAntwort
      if (!res.ok || !json.ok) {
        toast.error(json.fehler || 'Löschen fehlgeschlagen.')
        return
      }
      const daten = extrahiereAnsicht(json)
      if (daten) setAnsicht(daten)
      toast.success('Eintrag gelöscht.')
    } catch {
      toast.error('Netzwerkfehler beim Löschen.')
    }
  }

  const handleNeuerShop = async (e: FormEvent) => {
    e.preventDefault()
    if (!neuerName.trim() || !neueUrl.trim()) {
      toast.error('Bitte Name und URL eingeben.')
      return
    }
    setLegtAn(true)
    try {
      const res = await fetch('/api/shop-ueberwachung', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aktion: 'shop_anlegen', name: neuerName, url: neueUrl }),
      })
      const json = (await res.json()) as ApiAntwort
      if (!res.ok || !json.ok) {
        toast.error(json.fehler || 'Shop konnte nicht angelegt werden.')
        return
      }
      const daten = extrahiereAnsicht(json)
      if (daten) setAnsicht(daten)
      setNeuerName('')
      setNeueUrl('')
      toast.success('Shop hinzugefügt.')
    } catch {
      toast.error('Netzwerkfehler.')
    } finally {
      setLegtAn(false)
    }
  }

  const toggleShopAktiv = async (s: ShopEintrag) => {
    setSpeichertShopId(s.id)
    try {
      const res = await fetch('/api/shop-ueberwachung', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ typ: 'shop', id: s.id, aktiv: !s.aktiv }),
      })
      const json = (await res.json()) as ApiAntwort
      if (!res.ok || !json.ok) {
        toast.error(json.fehler || 'Status konnte nicht geändert werden.')
        return
      }
      const daten = extrahiereAnsicht(json)
      if (daten) setAnsicht(daten)
      toast.success(s.aktiv ? `${s.name} pausiert.` : `${s.name} aktiviert.`)
    } catch {
      toast.error('Netzwerkfehler.')
    } finally {
      setSpeichertShopId(null)
    }
  }

  const speichereShopEdit = async (id: string) => {
    setSpeichertShopId(id)
    try {
      const res = await fetch('/api/shop-ueberwachung', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ typ: 'shop', id, name: editShopName, url: editShopUrl }),
      })
      const json = (await res.json()) as ApiAntwort
      if (!res.ok || !json.ok) {
        toast.error(json.fehler || 'Änderung fehlgeschlagen.')
        return
      }
      const daten = extrahiereAnsicht(json)
      if (daten) setAnsicht(daten)
      setEditShopId(null)
      toast.success('Shop aktualisiert.')
    } catch {
      toast.error('Netzwerkfehler.')
    } finally {
      setSpeichertShopId(null)
    }
  }

  const loescheShopEintrag = async (s: ShopEintrag) => {
    const ok = await appConfirm({
      title: `${s.name} entfernen?`,
      message: 'Der Shop inklusive aller zugehörigen Check- und Downtime-Einträge wird gelöscht.',
      confirmLabel: 'Entfernen',
      danger: true,
    })
    if (!ok) return
    setSpeichertShopId(s.id)
    try {
      const res = await fetch(`/api/shop-ueberwachung?typ=shop&id=${encodeURIComponent(s.id)}`, {
        method: 'DELETE',
      })
      const json = (await res.json()) as ApiAntwort
      if (!res.ok || !json.ok) {
        toast.error(json.fehler || 'Löschen fehlgeschlagen.')
        return
      }
      const daten = extrahiereAnsicht(json)
      if (daten) setAnsicht(daten)
      toast.success(`${s.name} gelöscht.`)
    } catch {
      toast.error('Netzwerkfehler.')
    } finally {
      setSpeichertShopId(null)
    }
  }

  const stelleStandardWiederHer = async () => {
    try {
      const res = await fetch('/api/shop-ueberwachung', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aktion: 'standard_wiederherstellen' }),
      })
      const json = (await res.json()) as ApiAntwort
      if (!res.ok || !json.ok) {
        toast.error(json.fehler || 'Wiederherstellung fehlgeschlagen.')
        return
      }
      const daten = extrahiereAnsicht(json)
      if (daten) setAnsicht(daten)
      toast.success('Fehlende Standard-Shops wiederhergestellt.')
    } catch {
      toast.error('Netzwerkfehler.')
    }
  }

  const z = ansicht?.zusammenfassung

  return (
    <PageChrome className={pageContainerWideClass}>
      <PageHero
        eyebrow="Shopüberwachung"
        title="Shopüberwachung"
        description={
          <span>
            Live-Erreichbarkeit und automatisches Downtime-Protokoll für Ski- & Outdoor-Shops.
            {z?.letzterCheckAm ? ` Letzter Check: ${formatiereUhrzeitKurz(z.letzterCheckAm)}` : ''}
            {countdownText ? ` · Nächster Check in ${countdownText}` : ''}
          </span>
        }
        actions={
          <>
            <select
              aria-label="Automatisches Prüfintervall"
              value={String(intervallMs)}
              onChange={(e) => aendereIntervall(Number(e.target.value))}
              className="app-input-premium px-3 py-2 text-xs font-semibold text-[var(--app-text)] sm:text-sm"
            >
              {INTERVALL_OPTIONEN.map((opt) => (
                <option key={opt.ms} value={String(opt.ms)}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={pruefeAlle || migrationFehlt}
              onClick={() => void starteCheck()}
              className="inline-flex items-center justify-center gap-2 rounded-[0.875rem] bg-gradient-to-b from-emerald-500 to-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-emerald-950/25 ring-1 ring-white/15 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pruefeAlle ? (
                <>
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  Prüfe Shops…
                </>
              ) : (
                'Alle jetzt prüfen'
              )}
            </button>
          </>
        }
      />

      {migrationFehlt ? (
        <div className={`${appCardClass} border-amber-500/35 bg-amber-500/10 p-5`}>
          <h2 className="text-base font-semibold text-[var(--app-text)]">Datenbank-Migration erforderlich</h2>
          <p className="mt-1.5 text-sm text-[var(--app-text-muted)]">
            Die Tabellen für die Shopüberwachung existieren in Supabase noch nicht. Bitte einmalig die Migration{' '}
            <code className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-xs">
              supabase/migrations/20261212160000_shop_ueberwachung.sql
            </code>{' '}
            ausführen:
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <code className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 font-mono text-xs text-[var(--app-text)]">
              npm run db:shop-ueberwachung
            </code>
            <button type="button" onClick={() => void ladeAnsicht()} className={appSecondaryBtnClass}>
              Erneut laden
            </button>
          </div>
        </div>
      ) : null}

      {fehler && !migrationFehlt ? (
        <div className={`${appCardClass} border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300`}>
          {fehler}
        </div>
      ) : null}

      {offeneShops.length > 0 ? (
        <div className={`${appCardClass} border-rose-500/40 bg-rose-500/10 p-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" aria-hidden />
              <p className="text-sm font-semibold text-rose-300">
                Aktive Störung bei {offeneShops.length} Shop(s)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('downtimes')}
              className="text-xs font-semibold text-rose-300 underline underline-offset-2 hover:text-rose-200"
            >
              Zum Downtime-Protokoll →
            </button>
          </div>
          <ul className="mt-2 space-y-1 text-xs text-rose-200/90">
            {offeneShops.map((s) => {
              const dauerSek = s.offlineSeit
                ? berechneDowntimeSekunden(s.offlineSeit, null, null, jetztMs)
                : 0
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-x-2">
                  <span className="font-semibold">{s.name}</span>
                  <span>· seit {formatiereDauer(dauerSek)}</span>
                  {s.letzterHinweis ? <span className="opacity-80">({s.letzterHinweis})</span> : null}
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}

      {laden ? (
        <div className={appLoadingClass}>Lade Shopüberwachung…</div>
      ) : ansicht ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className={appKpiCardClass}>
              <p className={appLabelClass}>Online</p>
              <p className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--app-text)]">
                {z?.onlineShops ?? 0}{' '}
                <span className="text-sm font-medium text-[var(--app-text-muted)]">/ {z?.aktiveShops ?? 0}</span>
              </p>
              <p className="mt-1 text-xs text-[var(--app-text-muted)]">
                {(z?.unbekannteShops ?? 0) > 0
                  ? `${z?.unbekannteShops} noch nicht geprüft`
                  : 'Alle aktiven Shops geprüft'}
              </p>
            </div>

            <div className={appKpiCardClass}>
              <p className={appLabelClass}>Aktive Störungen</p>
              <p
                className={`mt-1.5 text-2xl font-bold tracking-tight ${
                  (z?.laufendeDowntimes ?? 0) > 0 ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {z?.laufendeDowntimes ?? 0}
              </p>
              <p className="mt-1 text-xs text-[var(--app-text-muted)]">
                {(z?.laufendeDowntimes ?? 0) > 0 ? 'Downtime läuft aktuell' : 'Keine aktive Störung'}
              </p>
            </div>

            <div className={appKpiCardClass}>
              <p className={appLabelClass}>Verfügbarkeit (30 Tage)</p>
              <p className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--app-text)]">
                {z?.verfuegbarkeit30TageProzent !== null && z?.verfuegbarkeit30TageProzent !== undefined
                  ? `${z.verfuegbarkeit30TageProzent.toFixed(1).replace('.', ',')} %`
                  : '—'}
              </p>
              <p className="mt-1 text-xs text-[var(--app-text-muted)]">Über alle Prüfungen</p>
            </div>

            <div className={appKpiCardClass}>
              <p className={appLabelClass}>Notierte Downtimes</p>
              <p className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--app-text)]">
                {z?.downtimesGesamt ?? 0}
              </p>
              <p className="mt-1 text-xs text-[var(--app-text-muted)]">
                Gesamtdauer: {formatiereDauer(z?.gesamteDowntimeSekunden ?? 0)}
              </p>
            </div>
          </div>

          <PageSubTabs
            selectId="shop-ueberwachung-tabs"
            tabs={TABS}
            active={tab}
            onChange={setTab}
            ariaLabel="Shopüberwachung Bereiche"
          />

          {tab === 'uebersicht' ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {ansicht.shops.map((shop) => {
                  const laufendPruefung = pruefeAlle || pruefeShopId === shop.id
                  const balkenSlots = 30
                  const fehlendeSlots = Math.max(0, balkenSlots - shop.letzteChecks.length)
                  return (
                    <article
                      key={shop.id}
                      className={`${appCardClass} flex min-w-0 flex-col justify-between p-4 transition ${
                        shop.aktuellerStatus === 'offline' && shop.aktiv ? 'border-rose-500/40' : ''
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <StatusPunkt shop={shop} />
                            <div className="min-w-0">
                              <h2 className="truncate text-[15px] font-semibold text-[var(--app-text)]">
                                {shop.name}
                              </h2>
                              <a
                                href={shop.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex max-w-full items-center gap-1 truncate text-xs text-[var(--app-text-muted)] hover:text-[var(--app-accent)]"
                              >
                                <span className="truncate">{domainAusUrl(shop.url)}</span>
                                <span aria-hidden>↗</span>
                              </a>
                            </div>
                          </div>
                          <ShopStatusBadge shop={shop} />
                        </div>

                        <div className="mt-4 grid grid-cols-4 gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-2.5 text-center">
                          <div>
                            <p className="text-[10px] font-medium text-[var(--app-text-muted)]">Antwort</p>
                            <p className="mt-0.5 text-xs font-semibold text-[var(--app-text)]">
                              {shop.letzteAntwortzeitMs !== null ? `${shop.letzteAntwortzeitMs} ms` : '—'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-medium text-[var(--app-text-muted)]">HTTP</p>
                            <p className="mt-0.5 text-xs font-semibold text-[var(--app-text)]">
                              {shop.letzterHttpStatus ?? '—'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-medium text-[var(--app-text-muted)]">30T Uptime</p>
                            <p className="mt-0.5 text-xs font-semibold text-[var(--app-text)]">
                              {shop.verfuegbarkeit30TageProzent !== null
                                ? `${shop.verfuegbarkeit30TageProzent.toFixed(1).replace('.', ',')}%`
                                : '—'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-medium text-[var(--app-text-muted)]">Downtimes</p>
                            <p
                              className={`mt-0.5 text-xs font-semibold ${
                                shop.downtimeAnzahl > 0 ? 'text-rose-400' : 'text-[var(--app-text)]'
                              }`}
                            >
                              {shop.downtimeAnzahl}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3">
                          <div className="mb-1 flex items-center justify-between text-[10px] text-[var(--app-text-muted)]">
                            <span>Letzte {balkenSlots} Checks</span>
                            <span>
                              {shop.downtimeAnzahl > 0
                                ? `Ausfallzeit: ${formatiereDauer(shop.gesamteDowntimeSekunden)}`
                                : '0 Ausfälle notiert'}
                            </span>
                          </div>
                          <div className="flex h-5 items-stretch gap-0.5">
                            {Array.from({ length: fehlendeSlots }).map((_, idx) => (
                              <span
                                key={`leer-${idx}`}
                                className="flex-1 rounded-[2px] bg-[var(--app-border)]/70"
                                title="Noch kein Check"
                              />
                            ))}
                            {shop.letzteChecks.map((c) => {
                              const farbe =
                                c.status === 'offline'
                                  ? 'bg-rose-500'
                                  : c.botSchutz
                                    ? 'bg-amber-400/85'
                                    : 'bg-emerald-500'
                              const info = [
                                formatiereDatumZeit(c.geprueftAm),
                                c.status === 'offline'
                                  ? 'Offline'
                                  : c.botSchutz
                                    ? 'Online (Bot-Schutz)'
                                    : 'Online',
                                c.httpStatus ? `HTTP ${c.httpStatus}` : null,
                                c.antwortzeitMs ? `${c.antwortzeitMs} ms` : null,
                                c.fehler,
                              ]
                                .filter(Boolean)
                                .join(' · ')
                              return (
                                <span
                                  key={c.id}
                                  className={`flex-1 rounded-[2px] ${farbe} transition-opacity hover:opacity-80`}
                                  title={info}
                                />
                              )
                            })}
                          </div>
                        </div>

                        {shop.letzterHinweis ? (
                          <p
                            className={`mt-2.5 truncate text-xs ${
                              shop.aktuellerStatus === 'offline'
                                ? 'text-rose-400'
                                : 'text-amber-400/90'
                            }`}
                            title={shop.letzterHinweis}
                          >
                            {shop.letzterHinweis}
                          </p>
                        ) : null}
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--app-border)] pt-3">
                        <span className="truncate text-[11px] text-[var(--app-text-muted)]">
                          Check: {formatiereUhrzeitKurz(shop.letzterCheckAm)}
                        </span>
                        <button
                          type="button"
                          disabled={laufendPruefung}
                          onClick={() => void starteCheck({ shopId: shop.id })}
                          className={`${appGhostBtnClass} shrink-0 text-xs disabled:opacity-50`}
                        >
                          {pruefeShopId === shop.id ? 'Prüft…' : 'Prüfen'}
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>

              <PageSection titleId="letzte-downtimes-vorschau" title="Zuletzt notierte Downtimes" density="compact">
                <PageSectionPanel density="compact">
                  {letzteFuenfDowntimes.length === 0 ? (
                    <p className="text-sm text-[var(--app-text-muted)]">
                      Bisher wurden noch keine Downtimes protokolliert.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {letzteFuenfDowntimes.map((d) => {
                        const dauerSek = berechneDowntimeSekunden(d.gestartetAm, d.beendetAm, d.dauerSekunden, jetztMs)
                        return (
                          <div
                            key={d.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-xs"
                          >
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  d.beendetAm
                                    ? 'bg-emerald-500/15 text-emerald-400'
                                    : 'bg-rose-500/15 text-rose-400'
                                }`}
                              >
                                {d.beendetAm ? 'Beendet' : 'Laufend'}
                              </span>
                              <span className="font-semibold text-[var(--app-text)]">{d.shopName}</span>
                              <span className="text-[var(--app-text-muted)]">
                                {formatiereDatumZeit(d.gestartetAm)}
                              </span>
                              {d.ursache ? (
                                <span className="truncate text-[var(--app-text-muted)]">· {d.ursache}</span>
                              ) : null}
                            </div>
                            <span className="font-mono font-semibold text-[var(--app-text)]">
                              {formatiereDauer(dauerSek)}
                            </span>
                          </div>
                        )
                      })}
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => setTab('downtimes')}
                          className="text-xs font-semibold text-[var(--app-accent)] hover:underline"
                        >
                          Alle {ansicht.downtimes.length} Downtimes im Protokoll öffnen →
                        </button>
                      </div>
                    </div>
                  )}
                </PageSectionPanel>
              </PageSection>
            </div>
          ) : null}

          {tab === 'downtimes' ? (
            <PageSection titleId="downtime-protokoll-titel" title="Downtime-Protokoll">
              <PageSectionPanel className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Nach Shop filtern"
                      value={filterShopId}
                      onChange={(e) => setFilterShopId(e.target.value)}
                      className="app-input-premium px-3 py-2 text-xs font-medium text-[var(--app-text)] sm:text-sm"
                    >
                      <option value="alle">Alle Shops</option>
                      {ansicht.shops.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Nach Status filtern"
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value as DowntimeStatusFilter)}
                      className="app-input-premium px-3 py-2 text-xs font-medium text-[var(--app-text)] sm:text-sm"
                    >
                      <option value="alle">Alle Status</option>
                      <option value="laufend">Nur laufende</option>
                      <option value="beendet">Nur beendete</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setManuellOffen((v) => !v)
                        if (!manuellOffen) setManuellStart(aktuellesDatetimeLocal())
                      }}
                      className={appSecondaryBtnClass}
                    >
                      {manuellOffen ? 'Formular schließen' : '+ Downtime manuell notieren'}
                    </button>
                    <button type="button" onClick={exportiereCsv} className={appSecondaryBtnClass}>
                      CSV exportieren
                    </button>
                  </div>
                </div>

                {manuellOffen ? (
                  <form
                    onSubmit={(e) => void handleManuelleDowntime(e)}
                    className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-4 sm:grid-cols-2 lg:grid-cols-3"
                  >
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[var(--app-text-muted)]">Shop</label>
                      <select
                        value={manuellShopId}
                        onChange={(e) => setManuellShopId(e.target.value)}
                        className={appInputClass}
                        required
                      >
                        {ansicht.shops.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[var(--app-text-muted)]">Beginn</label>
                      <input
                        type="datetime-local"
                        value={manuellStart}
                        onChange={(e) => setManuellStart(e.target.value)}
                        className={appInputClass}
                        required
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[var(--app-text-muted)]">
                        Ende (leer = läuft noch)
                      </label>
                      <input
                        type="datetime-local"
                        value={manuellEnde}
                        onChange={(e) => setManuellEnde(e.target.value)}
                        className={appInputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[var(--app-text-muted)]">Ursache</label>
                      <input
                        type="text"
                        placeholder="z. B. Wartungsseite / HTTP 503"
                        value={manuellUrsache}
                        onChange={(e) => setManuellUrsache(e.target.value)}
                        className={appInputClass}
                      />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-[var(--app-text-muted)]">Notiz</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Optionale Bemerkung…"
                          value={manuellNotiz}
                          onChange={(e) => setManuellNotiz(e.target.value)}
                          className={appInputClass}
                        />
                        <button
                          type="submit"
                          disabled={speichertManuell}
                          className="shrink-0 rounded-[0.875rem] bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-500 disabled:opacity-60"
                        >
                          {speichertManuell ? 'Speichert…' : 'Speichern'}
                        </button>
                      </div>
                    </div>
                  </form>
                ) : null}

                {gefilterteDowntimes.length === 0 ? (
                  <div className={appEmptyClass}>
                    Keine Downtime-Einträge für diesen Filter vorhanden.
                  </div>
                ) : (
                  <ResponsiveTableWrap>
                    <table className={appDataTableClass}>
                      <thead>
                        <tr>
                          <th>Shop</th>
                          <th>Status</th>
                          <th>Beginn</th>
                          <th>Ende</th>
                          <th>Dauer</th>
                          <th>Ursache</th>
                          <th>Notiz</th>
                          <th className="text-right">Aktionen</th>
                        </tr>
                      </thead>
                      <tbody>
                        {gefilterteDowntimes.map((d) => {
                          const dauerSek = berechneDowntimeSekunden(
                            d.gestartetAm,
                            d.beendetAm,
                            d.dauerSekunden,
                            jetztMs,
                          )
                          const entwurf = notizEntwuerfe[d.id] ?? d.notiz ?? ''
                          const geaendert = entwurf !== (d.notiz ?? '')
                          const beschaeftigt = speichertDowntimeId === d.id
                          return (
                            <tr key={d.id}>
                              <td className="font-semibold text-[var(--app-text)] whitespace-nowrap">
                                {d.shopName}
                              </td>
                              <td className="whitespace-nowrap">
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                    d.beendetAm
                                      ? 'bg-emerald-500/15 text-emerald-400'
                                      : 'bg-rose-500/15 text-rose-400'
                                  }`}
                                >
                                  {d.beendetAm ? 'Beendet' : 'Laufend'}
                                </span>
                              </td>
                              <td className="whitespace-nowrap text-xs text-[var(--app-text-muted)]">
                                {formatiereDatumZeit(d.gestartetAm)}
                              </td>
                              <td className="whitespace-nowrap text-xs text-[var(--app-text-muted)]">
                                {d.beendetAm ? formatiereDatumZeit(d.beendetAm) : 'Läuft…'}
                              </td>
                              <td className="whitespace-nowrap font-mono text-xs font-semibold text-[var(--app-text)]">
                                {formatiereDauer(dauerSek)}
                              </td>
                              <td className="max-w-[220px] text-xs text-[var(--app-text-muted)]">
                                <div className="truncate" title={d.ursache || ''}>
                                  {d.ursache || '—'}
                                </div>
                                {d.httpStatus ? (
                                  <span className="text-[10px] opacity-75">HTTP {d.httpStatus}</span>
                                ) : null}
                              </td>
                              <td className="min-w-[200px]">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={entwurf}
                                    placeholder="Notiz ergänzen…"
                                    onChange={(e) =>
                                      setNotizEntwuerfe((prev) => ({ ...prev, [d.id]: e.target.value }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault()
                                        void speichereDowntimeNotiz(d)
                                      }
                                    }}
                                    className="app-input-premium w-full px-2.5 py-1 text-xs text-[var(--app-text)]"
                                  />
                                  {geaendert ? (
                                    <button
                                      type="button"
                                      disabled={beschaeftigt}
                                      onClick={() => void speichereDowntimeNotiz(d)}
                                      className="shrink-0 rounded-lg bg-teal-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-500 disabled:opacity-60"
                                    >
                                      OK
                                    </button>
                                  ) : null}
                                </div>
                              </td>
                              <td className="whitespace-nowrap text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {!d.beendetAm ? (
                                    <button
                                      type="button"
                                      disabled={beschaeftigt}
                                      onClick={() => void beendeDowntimeJetzt(d)}
                                      className={`${appGhostBtnClass} text-xs text-emerald-400`}
                                    >
                                      Beenden
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    disabled={beschaeftigt}
                                    onClick={() => void loescheDowntimeEintrag(d)}
                                    className={`${appGhostBtnClass} text-xs text-rose-400`}
                                  >
                                    Löschen
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrap>
                )}
              </PageSectionPanel>
            </PageSection>
          ) : null}

          {tab === 'verwalten' ? (
            <div className="space-y-6">
              <PageSection titleId="shop-hinzufuegen" title="Neuen Shop hinzufügen" density="compact">
                <PageSectionPanel density="compact">
                  <form
                    onSubmit={(e) => void handleNeuerShop(e)}
                    className="flex flex-col gap-3 sm:flex-row sm:items-end"
                  >
                    <div className="flex-1">
                      <label className="mb-1 block text-xs font-medium text-[var(--app-text-muted)]">
                        Shop-Name
                      </label>
                      <input
                        type="text"
                        placeholder="z. B. Blue Tomato"
                        value={neuerName}
                        onChange={(e) => setNeuerName(e.target.value)}
                        className={appInputClass}
                        required
                      />
                    </div>
                    <div className="flex-[1.5]">
                      <label className="mb-1 block text-xs font-medium text-[var(--app-text-muted)]">
                        Shop-URL
                      </label>
                      <input
                        type="url"
                        placeholder="https://www.beispiel-shop.de/"
                        value={neueUrl}
                        onChange={(e) => setNeueUrl(e.target.value)}
                        className={appInputClass}
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={legtAn}
                      className="shrink-0 rounded-[0.875rem] bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-500 disabled:opacity-60"
                    >
                      {legtAn ? 'Speichert…' : 'Hinzufügen'}
                    </button>
                  </form>
                </PageSectionPanel>
              </PageSection>

              <PageSection titleId="shops-liste-verwalten" title="Überwachte Shops">
                <PageSectionPanel className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-[var(--app-text-muted)]">
                      Pausierte Shops werden bei automatischen und manuellen Gesamtläufen übersprungen.
                    </p>
                    <button
                      type="button"
                      onClick={() => void stelleStandardWiederHer()}
                      className={appSecondaryBtnClass}
                    >
                      Standard-Shops wiederherstellen
                    </button>
                  </div>

                  <div className="space-y-2">
                    {ansicht.shops.map((s) => {
                      const imEdit = editShopId === s.id
                      const beschaeftigt = speichertShopId === s.id
                      return (
                        <div
                          key={s.id}
                          className="flex flex-col gap-3 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          {imEdit ? (
                            <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                              <input
                                type="text"
                                value={editShopName}
                                onChange={(e) => setEditShopName(e.target.value)}
                                className={appInputClass}
                              />
                              <input
                                type="url"
                                value={editShopUrl}
                                onChange={(e) => setEditShopUrl(e.target.value)}
                                className={appInputClass}
                              />
                            </div>
                          ) : (
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <StatusPunkt shop={s} />
                                <span className="truncate text-sm font-semibold text-[var(--app-text)]">
                                  {s.name}
                                </span>
                                <ShopStatusBadge shop={s} />
                              </div>
                              <p className="mt-0.5 truncate text-xs text-[var(--app-text-muted)]">{s.url}</p>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            {imEdit ? (
                              <>
                                <button
                                  type="button"
                                  disabled={beschaeftigt}
                                  onClick={() => void speichereShopEdit(s.id)}
                                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                                >
                                  Speichern
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditShopId(null)}
                                  className={appGhostBtnClass}
                                >
                                  Abbrechen
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={beschaeftigt}
                                  onClick={() => void toggleShopAktiv(s)}
                                  className={appGhostBtnClass}
                                >
                                  {s.aktiv ? 'Pausieren' : 'Aktivieren'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditShopId(s.id)
                                    setEditShopName(s.name)
                                    setEditShopUrl(s.url)
                                  }}
                                  className={appGhostBtnClass}
                                >
                                  Bearbeiten
                                </button>
                                <button
                                  type="button"
                                  disabled={beschaeftigt}
                                  onClick={() => void loescheShopEintrag(s)}
                                  className={`${appGhostBtnClass} text-rose-400`}
                                >
                                  Löschen
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </PageSectionPanel>
              </PageSection>

              <div className={`${appCardClass} p-4`}>
                <h3 className="text-sm font-semibold text-[var(--app-text)]">
                  Automatische Prüfung im Hintergrund
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--app-text-muted)]">
                  Solange diese Seite geöffnet ist, prüft dein Browser die Shops automatisch im gewählten
                  Intervall. Zusätzlich läuft ein täglicher Vercel-Cron. Für lückenlose 5-Minuten-Checks rund
                  um die Uhr (auch bei geschlossenem Browser) kannst du den Endpunkt{' '}
                  <code className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[11px]">
                    /api/shop-ueberwachung/cron
                  </code>{' '}
                  über einen externen Cron-Dienst (z. B. cron-job.org) mit{' '}
                  <code className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[11px]">
                    Authorization: Bearer &lt;CRON_SECRET&gt;
                  </code>{' '}
                  oder{' '}
                  <code className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[11px]">
                    ?token=&lt;CRON_SECRET&gt;
                  </code>{' '}
                  aufrufen.
                </p>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </PageChrome>
  )
}
