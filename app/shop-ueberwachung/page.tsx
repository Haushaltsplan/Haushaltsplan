import type { Metadata } from 'next'
import { ShopUeberwachungClient } from '@/components/shop-ueberwachung/shop-ueberwachung.client'

export const metadata: Metadata = {
  title: 'Shopüberwachung',
  description: 'Verfügbarkeits- und Downtime-Überwachung für Ski- und Outdoor-Shops.',
}

export default function ShopUeberwachungPage() {
  return <ShopUeberwachungClient />
}
