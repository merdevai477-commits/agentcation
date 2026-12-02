import type { Metadata } from 'next'
import { LegalPage } from '@/components/legal/legal-page'

export const metadata: Metadata = {
  title: 'Terms of Service — Agentication',
  description: 'The terms that govern your use of Agentication. | شروط الاستخدام',
}

export default function TermsPage() {
  return <LegalPage doc="terms" />
}
