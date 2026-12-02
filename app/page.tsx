import type { Metadata } from 'next'
import { HomePage } from '@/components/home/home-page'

export const metadata: Metadata = {
  title: 'Agentication — AI agents for customer chat and engineering',
  description:
    'Dev Business answers your customers on WhatsApp, Instagram and Messenger. Dev Doctor turns production errors into reviewed GitHub pull requests. Arabic and English.',
  alternates: { canonical: '/' },
}

export default function Page() {
  return <HomePage />
}
