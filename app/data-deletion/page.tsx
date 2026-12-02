import type { Metadata } from 'next'
import { LegalPage } from '@/components/legal/legal-page'

export const metadata: Metadata = {
  title: 'User Data Deletion — Agentication',
  description: 'How to delete your data from Agentication. | حذف بيانات المستخدم',
}

export default function DataDeletionPage() {
  return <LegalPage doc="deletion" />
}
