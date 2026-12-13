/**
 * Next.js 16 Server-Startup Hook:
 * Startet lokal automatisch den unsichtbaren YouTube-Agent-Hintergrundworker,
 * sodass kein manuelles Terminal (`npm run youtube:agent:watch`) mehr nötig ist.
 */
export async function register() {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    !process.env.VERCEL &&
    !process.env.VERCEL_ENV &&
    process.env.NODE_ENV !== 'test' &&
    process.env.NEXT_PHASE !== 'phase-production-build' &&
    !process.argv.some((a) => a === 'build' || a === 'typegen') &&
    process.env.YOUTUBE_AGENT_AUTO_START !== '0'
  ) {
    try {
      const { stelleLokalenAgentWorkerSicher } = await import('@/lib/youtube/agent/worker-supervisor-server')
      await stelleLokalenAgentWorkerSicher({ quelle: 'next-boot' })
    } catch {
      /* Auto-Start darf Next.js-Serverboot niemals blockieren */
    }
  }
}
