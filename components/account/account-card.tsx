'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth, useClerk, useUser } from '@clerk/nextjs'
import { AlertTriangle, Camera, Loader2, LogOut, Trash2 } from 'lucide-react'
import { useBiznizLang } from '@/components/bizniz/use-bizniz-lang'

const MAX_PHOTO_BYTES = 5 * 1024 * 1024

/**
 * Shared by the business and developer profiles. The copy lives here rather
 * than in either product's dictionary, because both of them render this card.
 */
const COPY = {
  ar: {
    title: 'الحساب',
    sub: 'الاسم والصورة وتسجيل الخروج.',
    name: 'الاسم',
    saveName: 'حفظ الاسم',
    savingName: 'بيتحفظ…',
    saved: 'الاسم اتحدث.',
    nameRequired: 'اكتب الاسم.',
    changePhoto: 'تغيير الصورة',
    removePhoto: 'حذف الصورة',
    photoSize: 'الصورة لازم تكون أقل من 5 ميجا.',
    photoType: 'اختار صورة.',
    signOut: 'تسجيل الخروج',
    signingOut: 'بيسجل خروج…',
    danger: 'منطقة الخطر',
    deleteCta: 'حذف الحساب',
    deleteWarn: 'الحذف نهائي ومش بيترجع. هيتمسح:',
    wipes: [
      'جلسة واتساب وربط إنستجرام وماسنجر',
      'قصة البيزنز وتدريب الأيجينت',
      'كل المحادثات والعملاء',
      'تسجيل الدخول نفسه',
    ],
    confirmPrompt: 'اكتب إيميلك للتأكيد:',
    confirmPlaceholder: 'الإيميل بتاعك',
    confirmCta: 'احذف نهائيًا',
    cancel: 'إلغاء',
    deleting: 'بيحذف…',
    mismatch: 'الإيميل مش مطابق.',
  },
  en: {
    title: 'Account',
    sub: 'Name, photo, and sign out.',
    name: 'Name',
    saveName: 'Save name',
    savingName: 'Saving…',
    saved: 'Name updated.',
    nameRequired: 'Enter your name.',
    changePhoto: 'Change photo',
    removePhoto: 'Remove photo',
    photoSize: 'Photo must be under 5 MB.',
    photoType: 'Choose an image.',
    signOut: 'Sign out',
    signingOut: 'Signing out…',
    danger: 'Danger zone',
    deleteCta: 'Delete account',
    deleteWarn: 'Deletion is permanent and cannot be undone. This erases:',
    wipes: [
      'Your WhatsApp session and Instagram/Messenger links',
      'Your Business Story and agent training',
      'Every conversation and client',
      'The login itself',
    ],
    confirmPrompt: 'Type your email to confirm:',
    confirmPlaceholder: 'your email',
    confirmCta: 'Delete permanently',
    cancel: 'Cancel',
    deleting: 'Deleting…',
    mismatch: 'That email does not match.',
  },
} as const

function profileName(user: { fullName: string | null; unsafeMetadata: Record<string, unknown> } | null | undefined) {
  const stored = user?.unsafeMetadata?.fullName
  if (typeof stored === 'string' && stored.trim()) return stored.trim()
  return user?.fullName?.trim() || ''
}

export function AccountCard({ className = '' }: { className?: string }) {
  const { lang } = useBiznizLang()
  const t = COPY[lang === 'ar' ? 'ar' : 'en']
  const { user } = useUser()
  const { signOut } = useClerk()
  const { getToken } = useAuth()
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)

  const [confirming, setConfirming] = useState(false)
  const [typed, setTyped] = useState('')
  const [name, setName] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState<'none' | 'signout' | 'delete' | 'name' | 'photo'>('none')
  const [error, setError] = useState('')

  const email = user?.primaryEmailAddress?.emailAddress || ''
  const matches = typed.trim().toLowerCase() === email.toLowerCase() && email.length > 0
  const currentName = profileName(user)
  const initial = (name || currentName || email || 'U').trim().charAt(0).toUpperCase()

  useEffect(() => {
    setName(currentName)
  }, [currentName])

  async function handleSaveName() {
    if (!user) return
    const trimmed = name.trim()
    if (!trimmed) {
      setError(t.nameRequired)
      return
    }
    setBusy('name')
    setError('')
    setNotice('')
    try {
      const parts = trimmed.split(/\s+/)
      await user.update({
        firstName: parts[0],
        lastName: parts.slice(1).join(' ') || '',
      })
      await user.updateMetadata({ unsafeMetadata: { fullName: trimmed } })
      setNotice(t.saved)
      router.refresh()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy('none')
    }
  }

  async function handlePhoto(file: File | undefined) {
    if (!user || !file) return
    if (!file.type.startsWith('image/')) {
      setError(t.photoType)
      return
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError(t.photoSize)
      return
    }
    setBusy('photo')
    setError('')
    setNotice('')
    try {
      await user.setProfileImage({ file })
      router.refresh()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy('none')
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function handleRemovePhoto() {
    if (!user) return
    setBusy('photo')
    setError('')
    try {
      await user.setProfileImage({ file: null })
      router.refresh()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy('none')
    }
  }

  async function handleSignOut() {
    setBusy('signout')
    await signOut({ redirectUrl: '/' })
  }

  async function handleDelete() {
    if (!matches) {
      setError(t.mismatch)
      return
    }
    setBusy('delete')
    setError('')
    try {
      const token = await getToken()
      const res = await fetch('/api/account', {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) throw new Error(data.error || res.statusText)
      // The session now points at a user that no longer exists.
      await signOut({ redirectUrl: '/' })
    } catch (err) {
      setError((err as Error).message)
      setBusy('none')
    }
  }

  return (
    <section className={`bz-account rounded-2xl border border-white/8 bg-white/[0.03] p-4 ${className}`}>
      <h2 className="bz-account__title">{t.title}</h2>
      <p className="mt-1 text-xs text-slate-500">{t.sub}</p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="bz-avatar bz-avatar--lg">
          {user?.hasImage ? <img src={user.imageUrl} alt="" /> : initial}
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="sr-only"
            onChange={(event) => void handlePhoto(event.target.files?.[0])}
          />
          <button
            type="button"
            className="bz-account__btn"
            disabled={busy !== 'none'}
            onClick={() => fileRef.current?.click()}
          >
            {busy === 'photo' ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
            {t.changePhoto}
          </button>
          {user?.hasImage ? (
            <button
              type="button"
              className="bz-account__btn"
              disabled={busy !== 'none'}
              onClick={() => void handleRemovePhoto()}
            >
              {t.removePhoto}
            </button>
          ) : null}
        </div>
      </div>

      <label className="mt-4 block text-xs text-slate-400">
        {t.name}
        <input
          className="bz-account__input"
          value={name}
          maxLength={80}
          autoComplete="name"
          onChange={(event) => {
            setName(event.target.value)
            setNotice('')
          }}
        />
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="bz-account__btn bz-account__btn--primary"
          disabled={busy !== 'none' || name.trim() === currentName}
          onClick={() => void handleSaveName()}
        >
          {busy === 'name' ? <Loader2 size={14} className="animate-spin" /> : null}
          {busy === 'name' ? t.savingName : t.saveName}
        </button>
        {notice ? <span className="text-xs text-emerald-300">{notice}</span> : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-4">
        <span className="truncate text-xs text-slate-400" dir="ltr">
          {email || '—'}
        </span>
        <button
          type="button"
          className="bz-account__btn"
          disabled={busy !== 'none'}
          onClick={() => void handleSignOut()}
        >
          {busy === 'signout' ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <LogOut size={14} />
          )}
          {busy === 'signout' ? t.signingOut : t.signOut}
        </button>
      </div>

      <div className="mt-4 rounded-xl border border-rose-400/20 bg-rose-500/[0.07] p-3">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-rose-300">
          <AlertTriangle size={12} />
          {t.danger}
        </p>

        {!confirming ? (
          <button
            type="button"
            className="mt-3 inline-flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-100 transition hover:border-rose-400/50 hover:bg-rose-500/20"
            onClick={() => {
              setConfirming(true)
              setError('')
            }}
          >
            <Trash2 size={14} />
            {t.deleteCta}
          </button>
        ) : (
          <div className="mt-3">
            <p className="text-xs text-rose-100/90">{t.deleteWarn}</p>
            <ul className="mt-2 space-y-1 text-xs text-rose-100/70">
              {t.wipes.map((line) => (
                <li key={line}>· {line}</li>
              ))}
            </ul>

            <label className="mt-3 block text-xs text-slate-300">
              {t.confirmPrompt}
              <input
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white outline-none placeholder:text-slate-600 focus:border-rose-400/40"
                dir="ltr"
                autoComplete="off"
                placeholder={t.confirmPlaceholder}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
            </label>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-xl bg-rose-500/90 px-3 py-2 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={!matches || busy !== 'none'}
                onClick={() => void handleDelete()}
              >
                {busy === 'delete' ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Trash2 size={14} />
                )}
                {busy === 'delete' ? t.deleting : t.confirmCta}
              </button>
              <button
                type="button"
                className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10 disabled:opacity-50"
                disabled={busy !== 'none'}
                onClick={() => {
                  setConfirming(false)
                  setTyped('')
                  setError('')
                }}
              >
                {t.cancel}
              </button>
            </div>
          </div>
        )}

        {error ? <p className="mt-2 text-xs text-rose-200">{error}</p> : null}
      </div>
    </section>
  )
}
