'use client'

import { useEffect, useState } from 'react'
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react'
import type { Lang } from '@/lib/copy'
import { getDesktop } from '@/lib/desktop-bridge'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function DevusePwaInstall({ lang }: { lang: Lang }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [visible, setVisible] = useState(false)
  const [showGuide, setShowGuide] = useState(false)
  const [isIos, setIsIos] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (getDesktop()) return
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true
    if (isStandalone) return

    const ua = window.navigator.userAgent || ''
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua)
    const ios = /iPhone|iPad|iPod/i.test(ua)
    setIsIos(ios)

    const dismissed = window.localStorage.getItem('agentication_pwa_dismissed') === '1'
    if (mobile && !dismissed) {
      setVisible(true)
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
      if (!dismissed) setVisible(true)
    }
    const onInstalled = () => {
      setVisible(false)
      setShowGuide(false)
      setDeferredPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (!visible) return null

  async function handleInstallClick() {
    if (deferredPrompt) {
      await deferredPrompt.prompt()
      const choice = await deferredPrompt.userChoice.catch(() => ({ outcome: 'dismissed' as const }))
      if (choice.outcome === 'accepted') {
        setVisible(false)
      }
      setDeferredPrompt(null)
      return
    }
    setShowGuide(true)
  }

  function handleDismiss() {
    setVisible(false)
    setShowGuide(false)
    try {
      window.localStorage.setItem('agentication_pwa_dismissed', '1')
    } catch {
      /* ignore storage errors */
    }
  }

  const isAr = lang === 'ar'

  return (
    <>
      <div className="mx-3 mt-2.5 flex items-center justify-between gap-2 rounded-2xl border border-cyan-400/20 bg-gradient-to-r from-cyan-500/12 via-blue-500/10 to-violet-500/10 px-3 py-2 backdrop-blur-md lg:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-cyan-400/30 bg-[#0b1222]">
            <Smartphone size={14} className="text-cyan-300" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[11px] font-semibold text-white">
              {isAr ? 'ثبّت Agentication كتطبيق على موبايلك' : 'Install Agentication App'}
            </p>
            <p className="truncate text-[10px] text-slate-300/80">
              {isAr ? 'وصول سريع لكل الداشبورد وDevuse بدون متصفح' : 'One-tap full-screen home screen shortcut'}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleInstallClick()}
            className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-cyan-400 to-blue-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 shadow-[0_0_14px_rgba(34,211,238,0.3)] active:scale-95"
          >
            <Download size={12} />
            <span>{isAr ? 'تثبيت' : 'Install'}</span>
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install banner"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {showGuide ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#090f1e]/95 p-5 shadow-[0_24px_80px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-cyan-400/30 bg-[#0b1222]">
                  <img src="/logo-mark.svg" alt="Devuse" width={22} height={22} />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    {isAr ? 'تثبيت Agentication على الشاشة الرئيسية' : 'Add Agentication to Home Screen'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {isAr ? 'يفتح كأنه تطبيق أصلي بملء الشاشة' : 'Opens full-screen like a native app'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300"
              >
                <X size={15} />
              </button>
            </div>

            <div className="space-y-2.5 text-xs text-slate-200">
              {isIos ? (
                <>
                  <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                    <Share size={16} className="shrink-0 text-cyan-300" />
                    <span>
                      {isAr
                        ? '1. اضغط على زر المشاركة (Share) في أسفل متصفح Safari.'
                        : '1. Tap the Share button at the bottom of Safari.'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                    <PlusSquare size={16} className="shrink-0 text-cyan-300" />
                    <span>
                      {isAr
                        ? '2. اختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen) ثم إضافة.'
                        : '2. Select "Add to Home Screen" and tap Add.'}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                    <Smartphone size={16} className="shrink-0 text-cyan-300" />
                    <span>
                      {isAr
                        ? '1. اضغط على القائمة (⋮) في أعلى المتصفح.'
                        : '1. Tap the menu (⋮) in the top corner of Chrome.'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                    <PlusSquare size={16} className="shrink-0 text-cyan-300" />
                    <span>
                      {isAr
                        ? '2. اختر "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية" (Add to Home screen).'
                        : '2. Choose "Install app" or "Add to Home screen".'}
                    </span>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 py-2.5 text-xs font-semibold text-slate-950"
            >
              {isAr ? 'فهمت، تمام' : 'Got it'}
            </button>
          </div>
        </div>
      ) : null}
    </>
  )
}
