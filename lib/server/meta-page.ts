import { prisma } from './prisma'
import { decryptMeta, encryptMeta } from './meta-token'
import {
  instagramConfigured,
  messengerConfigured,
  subscribeInstagram,
  subscribePage,
  type InstagramProfile,
  type MetaPageAccount,
} from './meta-graph'

export type MetaPlatform = 'instagram' | 'messenger'

export type MetaChannelPublic = {
  connected: boolean
  available: boolean
  accountName?: string
  instagramUsername?: string | null
}

type Row = {
  platform: string
  pageName: string
  instagramUsername: string | null
}

export function publicMetaChannels(rows: Row[]) {
  const pick = (platform: MetaPlatform, available: boolean): MetaChannelPublic => {
    const row = rows.find((r) => r.platform === platform)
    if (!row) return { connected: false, available }
    return {
      connected: true,
      available,
      accountName: row.pageName,
      instagramUsername: row.instagramUsername,
    }
  }
  return {
    instagram: pick('instagram', instagramConfigured()),
    messenger: pick('messenger', messengerConfigured()),
  }
}

export async function findMetaPageByAccount(platform: MetaPlatform, accountId: string) {
  return prisma.metaPage.findFirst({
    where: { platform, OR: [{ pageId: accountId }, { instagramId: accountId }] },
  })
}

/** Messenger: a Facebook Page the user manages. Instagram comes along only as a label. */
export async function saveManagedPage(userId: string, organizationId: string, page: MetaPageAccount) {
  const ig = page.instagram_business_account
  const data = {
    userId,
    pageId: page.id,
    pageName: page.name.slice(0, 255),
    instagramId: ig?.id || null,
    instagramUsername: ig?.username?.replace(/^@/, '').slice(0, 64) || null,
    tokenCipher: encryptMeta(page.access_token),
  }
  const row = await prisma.metaPage.upsert({
    where: { organizationId_platform: { organizationId, platform: 'messenger' } },
    create: { organizationId, platform: 'messenger', ...data },
    update: data,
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

/** Instagram Login: the professional account connects on its own, no Facebook Page involved. */
export async function saveInstagramAccount(
  userId: string,
  organizationId: string,
  profile: InstagramProfile,
  token: string,
) {
  const username = profile.username.replace(/^@/, '').slice(0, 64)
  const data = {
    userId,
    pageId: profile.id,
    pageName: (username || profile.id).slice(0, 255),
    instagramId: profile.id,
    instagramUsername: username || null,
    tokenCipher: encryptMeta(token),
  }
  const row = await prisma.metaPage.upsert({
    where: { organizationId_platform: { organizationId, platform: 'instagram' } },
    create: { organizationId, platform: 'instagram', ...data },
    update: data,
  })

  let subscribed = true
  try {
    await subscribeInstagram(profile.id, token)
  } catch (err) {
    subscribed = false
    console.error('[meta] subscribe instagram', (err as Error).message)
  }
  return { row, subscribed }
}

/** Existing connections never called subscribed_apps. Safe to POST again. */
export async function ensureInstagramSubscription(row: {
  platform: string
  pageId: string
  instagramId: string | null
  tokenCipher: string
}) {
  if (row.platform !== 'instagram') return
  const igId = row.instagramId || row.pageId
  if (!igId) return
  await subscribeInstagram(igId, decryptMeta(row.tokenCipher))
}

export async function pageToken(row: { tokenCipher: string }) {
  return decryptMeta(row.tokenCipher)
}
