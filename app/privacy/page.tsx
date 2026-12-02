import type { Metadata } from 'next'
import { LegalPage } from '@/components/legal/legal-page'

export const metadata: Metadata = {
  title: 'Privacy Policy — Agentication',
  description: 'How Agentication collects, uses and protects your data. | سياسة الخصوصية',
}

export default function PrivacyPage() {
  return <LegalPage doc="privacy" />
}
