import { inngest } from '@/lib/inngest/client'
import { runWithPrimaeremOwner } from '@/lib/request-owner'
import { laufeScan } from '@/lib/portfolio-analyse/nachkauf-radar/nachkauf-radar-scan-server'
import { fuehreCloudPhaseAus } from '@/lib/youtube/agent/cloud-runner-server'
import { holeAgentAuftrag, listeFaelligeAgentAuftraege } from '@/lib/youtube/agent/queue-server'

/**
 * Durable Nachkauf-Cron-Scan: mehrere Steps à max. 3 Titel,
 * statt alles in einem Vercel-Timeout.
 */
export const nachkaufCronScanFn = inngest.createFunction(
  {
    id: 'nachkauf-cron-scan',
    retries: 2,
    triggers: [{ event: 'nachkauf/cron.scan' }],
  },
  async ({ step }) => {
    return runWithPrimaeremOwner(async () => {
      let offset = 0
      let gescanntGesamt = 0
      let gesamtAnzahl = 0
      const MAX_RUNDEN = 16

      for (let runde = 0; runde < MAX_RUNDEN; runde++) {
        const ergebnis = await step.run(`scan-runde-${runde}`, async () =>
          laufeScan({
            erzwingen: false,
            offset,
            maxProAufruf: 3,
            zeitBudgetMs: 50_000,
          }),
        )

        gesamtAnzahl = ergebnis.gesamtAnzahl
        if (ergebnis.gescannt === 0) break
        gescanntGesamt += ergebnis.gescannt
        offset += ergebnis.gescannt
        if ((ergebnis.verbleibend ?? 0) === 0) break
      }

      return {
        ok: true as const,
        gescannt: gescanntGesamt,
        gesamtAnzahl,
        zeitstempel: new Date().toISOString(),
      }
    })
  },
)

/**
 * Durable YouTube-Longform-Produktion via Inngest:
 * Wartet bei zukünftigem `startAm` punktgenau per `step.sleepUntil`, und arbeitet dann
 * jede Produktionsphase einzeln mit Checkpoints & automatischem Retry ab.
 */
export const youtubeAgentProduktionFn = inngest.createFunction(
  {
    id: 'youtube-agent-produktion',
    concurrency: { limit: 1 },
    retries: 2,
    cancelOn: [{ event: 'youtube-agent/auftrag.abbrechen', match: 'data.auftragId' }],
    triggers: [{ event: 'youtube-agent/auftrag.ausfuehren' }],
  },
  async ({ event, step }) => {
    const auftragId = String((event.data as { auftragId?: string } | undefined)?.auftragId ?? '').trim()
    if (!auftragId) return { ok: false as const, grund: 'auftragId fehlt' }

    const startInfo = await step.run('lade-auftrag-start', () =>
      runWithPrimaeremOwner(async () => {
        const auftrag = await holeAgentAuftrag(auftragId)
        return auftrag
          ? { id: auftrag.id, status: auftrag.status, startAm: auftrag.startAm }
          : null
      }),
    )
    if (!startInfo || (startInfo.status !== 'wartend' && startInfo.status !== 'laeuft')) {
      return { ok: true as const, uebersprungen: true, auftragId }
    }

    if (startInfo.startAm) {
      const startMs = Date.parse(startInfo.startAm)
      if (Number.isFinite(startMs) && startMs > Date.now() + 5_000) {
        await step.sleepUntil('warte-auf-geplante-startzeit', new Date(startMs))
      }
    }

    for (let runde = 0; runde < 28; runde++) {
      const res = await step.run(`agent-phase-${runde}`, () =>
        runWithPrimaeremOwner(() =>
          fuehreCloudPhaseAus(auftragId, {
            zeitBudgetMs: 180_000,
            heartbeatMode: 'cloud-inngest',
          }),
        ),
      )
      if (res.fertig) {
        return { ok: true as const, auftragId, phase: res.phase }
      }
      if (res.phase === 'render_polling') {
        await step.sleep(`warte-auf-lambda-${runde}`, '20s')
      }
    }

    return { ok: true as const, auftragId, hinweis: 'Maximale Schrittzahl erreicht' }
  },
)

/**
 * Sicherheits-Scheduler: Prüft alle 5 Minuten auf fällige Aufträge und triggert sie in Inngest.
 */
export const youtubeAgentSchedulerFn = inngest.createFunction(
  {
    id: 'youtube-agent-scheduler',
    retries: 1,
    triggers: [{ cron: '*/5 * * * *' }],
  },
  async ({ step }) => {
    const angestossen = await step.run('pruefe-faellige-youtube-auftraege', () =>
      runWithPrimaeremOwner(async () => {
        const faellige = await listeFaelligeAgentAuftraege()
        if (!faellige.length) return 0
        await inngest.send(
          faellige.map((a) => ({
            id: `yt-agent-${a.id}-r${a.reparaturVersuche ?? 0}`,
            name: 'youtube-agent/auftrag.ausfuehren' as const,
            data: { auftragId: a.id },
          })),
        )
        return faellige.length
      }),
    )
    return { ok: true as const, angestossen, zeitstempel: new Date().toISOString() }
  },
)

export const inngestFunctions = [nachkaufCronScanFn, youtubeAgentProduktionFn, youtubeAgentSchedulerFn]
