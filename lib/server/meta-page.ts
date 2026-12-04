import { prisma } from './prisma'
import { decryptMeta, encryptMeta } from './meta-token'
import { subscribePage, type MetaPageAccount } from './meta-graph'

export type MetaPagePublic = {
  connected: boolean
  pageId?: string
  pageName?: string
  instagramId?: string | null
  instagramUsername?: string | null
}

export function publicMetaPage(row: {
  pageId: string
  pageName: string
  instagramId: string | null
  instagramUsername: string | null
} | null): MetaPagePublic {
  if (!row) return { connected: false }
  return {
    connected: true,
    pageId: row.pageId,
    pageName: row.pageName,
    instagramId: row.instagramId,
    instagramUsername: row.instagramUsername,
  }
}

export async function findMetaPageByAccount(accountId: string) {
  return prisma.metaPage.findFirst({
    where: { OR: [{ pageId: accountId }, { instagramId: accountId }] },
  })
}

export async function saveManagedPage(
  userId: string,
  organizationId: string,
  page: MetaPageAccount,
) {
  const ig = page.instagram_business_account
  const row = await prisma.metaPage.upsert({
    where: { organizationId },
    create: {
      userId,
      organizationId,
      pageId: page.id,
      pageName: page.name.slice(0, 255),
      instagramId: ig?.id || null,
      instagramUsername: ig?.username?.replace(/^@/, '').slice(0, 64) || null,
      tokenCipher: encryptMeta(page.access_token),
    },
    update: {
      userId,
      pageId: page.id,
      pageName: page.name.slice(0, 255),
      instagramId: ig?.id || null,
      instagramUsername: ig?.username?.replace(/^@/, '').slice(0, 64) || null,
      tokenCipher: encryptMeta(page.access_token),
    },
  })

  let subscribed = true
  try {
    await subscribePage(page.id, page.access_token)
  } catch (err) {
    subscribed = false
    console.error('[meta] subscribe page', (err as Error).message)
  }
  return { row, subscribed }
}

export async function pageToken(row: { tokenCipher: string }) {
  return decryptMeta(row.tokenCipher)
}
