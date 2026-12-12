/**
 * Shopüberwachung API:
 * GET = Status & Downtime-Protokoll laden
 * POST = Check ausführen, Shop anlegen, Standard-Shops wiederherstellen oder Downtime manuell erfassen
 * PATCH = Shop bearbeiten/pausieren oder Downtime-Notiz/Ende aktualisieren
 * DELETE = Shop oder Downtime löschen
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import {
  ShopMigrationFehltError,
  aktualisiereDowntime,
  aktualisiereShop,
  ladeShopUeberwachungAnsicht,
  legeManuelleDowntimeAn,
  legeShopAn,
  loescheDowntime,
  loescheShop,
  pruefeAlleShops,
  stelleStandardShopsSicher,
} from '@/lib/shop-ueberwachung/db-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

function fehlerAntwort(e: unknown, fallback: string) {
  const migrationFehlt = e instanceof ShopMigrationFehltError
  return {
    ok: false as const,
    fehler: e instanceof Error ? e.message : fallback,
    ...(migrationFehlt ? { migrationFehlt: true as const } : {}),
  }
}

export async function GET(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    try {
      return { ok: true as const, ...(await ladeShopUeberwachungAnsicht()) }
    } catch (e) {
      return fehlerAntwort(e, 'Shopüberwachung konnte nicht geladen werden.')
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: {
      aktion?: unknown
      shopId?: unknown
      name?: unknown
      url?: unknown
      gestartetAm?: unknown
      beendetAm?: unknown
      ursache?: unknown
      notiz?: unknown
    }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }

    try {
      if (body.aktion === 'pruefen') {
        const shopId = typeof body.shopId === 'string' && body.shopId.trim() ? body.shopId.trim() : undefined
        const ergebnis = await pruefeAlleShops({ shopId })
        return { ok: true as const, ...ergebnis }
      }

      if (body.aktion === 'shop_anlegen') {
        const name = typeof body.name === 'string' ? body.name : ''
        const url = typeof body.url === 'string' ? body.url : ''
        const ansicht = await legeShopAn({ name, url })
        return { ok: true as const, ...ansicht }
      }

      if (body.aktion === 'standard_wiederherstellen') {
        await stelleStandardShopsSicher({ erzwingeFehlende: true })
        const ansicht = await ladeShopUeberwachungAnsicht()
        return { ok: true as const, ...ansicht }
      }

      if (body.aktion === 'downtime_manuell') {
        const shopId = typeof body.shopId === 'string' ? body.shopId.trim() : ''
        const gestartetAm = typeof body.gestartetAm === 'string' ? body.gestartetAm.trim() : ''
        const beendetAm = typeof body.beendetAm === 'string' ? body.beendetAm.trim() : null
        const ursache = typeof body.ursache === 'string' ? body.ursache : null
        const notiz = typeof body.notiz === 'string' ? body.notiz : null
        if (!shopId || !gestartetAm) {
          return { ok: false as const, fehler: 'Shop und Beginn sind erforderlich.' }
        }
        const ansicht = await legeManuelleDowntimeAn({
          shopId,
          gestartetAm,
          beendetAm,
          ursache,
          notiz,
        })
        return { ok: true as const, ...ansicht }
      }

      return { ok: false as const, fehler: 'Unbekannte Aktion.' }
    } catch (e) {
      return fehlerAntwort(e, 'Aktion fehlgeschlagen.')
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}

export async function PATCH(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: {
      typ?: unknown
      id?: unknown
      name?: unknown
      url?: unknown
      aktiv?: unknown
      notiz?: unknown
      beendetAm?: unknown
    }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }

    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (!id) return { ok: false as const, fehler: 'ID fehlt.' }

    try {
      if (body.typ === 'shop') {
        const ansicht = await aktualisiereShop(id, {
          ...(typeof body.name === 'string' ? { name: body.name } : {}),
          ...(typeof body.url === 'string' ? { url: body.url } : {}),
          ...(typeof body.aktiv === 'boolean' ? { aktiv: body.aktiv } : {}),
        })
        return { ok: true as const, ...ansicht }
      }

      if (body.typ === 'downtime') {
        const ansicht = await aktualisiereDowntime(id, {
          ...(body.notiz !== undefined ? { notiz: typeof body.notiz === 'string' ? body.notiz : null } : {}),
          ...(typeof body.beendetAm === 'string' ? { beendetAm: body.beendetAm } : {}),
        })
        return { ok: true as const, ...ansicht }
      }

      return { ok: false as const, fehler: 'Unbekannter Typ.' }
    } catch (e) {
      return fehlerAntwort(e, 'Aktualisierung fehlgeschlagen.')
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}

export async function DELETE(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    const url = new URL(req.url)
    const typ = url.searchParams.get('typ')
    const id = (url.searchParams.get('id') || '').trim()
    if (!id) return { ok: false as const, fehler: 'ID fehlt.' }

    try {
      if (typ === 'shop') {
        const ansicht = await loescheShop(id)
        return { ok: true as const, ...ansicht }
      }
      if (typ === 'downtime') {
        const ansicht = await loescheDowntime(id)
        return { ok: true as const, ...ansicht }
      }
      return { ok: false as const, fehler: 'Unbekannter Typ.' }
    } catch (e) {
      return fehlerAntwort(e, 'Löschen fehlgeschlagen.')
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
