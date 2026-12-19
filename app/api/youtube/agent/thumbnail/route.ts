/**
 * Owner-geschützte Auslieferungs-Route für generierte Post-Production-Thumbnails (`thumbnail_A/B/C.png`)
 * und `thumbnail_recommendation.md` aus Supabase Storage (`youtube-longform`).
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { ladeHerunter } from '@/lib/youtube/longform/longform-db-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  return jsonMitOwner(request, async (owner) => {
    const { searchParams } = new URL(request.url)
    const rawPath = (searchParams.get('path') ?? '').trim()
    const download = searchParams.get('download') === '1'

    const allowedPrefix = `${owner}/agent-thumbnails/`
    if (!rawPath || rawPath.includes('..') || !rawPath.startsWith(allowedPrefix)) {
      return NextResponse.json({ error: 'Ungültiger Thumbnail-Pfad.' }, { status: 400 })
    }

    const fileName = rawPath.split('/').pop() ?? 'thumbnail.png'
    if (!/^(thumbnail_[ABC]\.(?:png|jpg|jpeg)|thumbnail_recommendation\.md)$/i.test(fileName)) {
      return NextResponse.json({ error: 'Nicht erlaubter Dateiname.' }, { status: 400 })
    }

    const buf = await ladeHerunter(rawPath)
    if (!buf) {
      return NextResponse.json({ error: 'Thumbnail nicht gefunden.' }, { status: 404 })
    }
    const contentType = fileName.endsWith('.md')
      ? 'text/markdown; charset=utf-8'
      : fileName.endsWith('.png')
        ? 'image/png'
        : 'image/jpeg'

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'private, max-age=3600',
        ...(download ? { 'Content-Disposition': `attachment; filename="${fileName}"` } : {}),
      },
    })
  })
}
