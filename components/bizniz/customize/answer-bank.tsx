'use client'

import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@clerk/nextjs'
import { Check, Loader2, Plus, Trash2, X } from 'lucide-react'
import {
  createAnswer,
  deleteAnswer,
  fetchAnswers,
  updateAnswer,
  type AnswerEntry,
} from '@/lib/bizniz/api'
import { customizeCopy } from '@/lib/bizniz/customize-copy'
import type { Lang } from '@/lib/copy'
import { cn } from '@/lib/utils'

function intentLabel(t: ReturnType<typeof customizeCopy>, intent: string) {
  const labels: Record<string, string> = {
    price: t.bankIntentPrice,
    hours: t.bankIntentHours,
    location: t.bankIntentLocation,
    delivery: t.bankIntentDelivery,
    payment: t.bankIntentPayment,
    contact: t.bankIntentContact,
    availability: t.bankIntentAvailability,
  }
  return labels[intent] || t.bankIntentCustom
}

export function AnswerBank({ lang }: { lang: Lang }) {
  const t = customizeCopy(lang)
  const { getToken } = useAuth()
  const [rows, setRows] = useState<AnswerEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [adding, setAdding] = useState(false)
  const [newQ, setNewQ] = useState('')
  const [newA, setNewA] = useState('')

  const load = useCallback(async () => {
    try {
      setRows(await fetchAnswers(() => getToken()))
      setError('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [getToken])

  useEffect(() => {
    void load()
  }, [load])

  async function run(id: string, action: () => Promise<unknown>) {
    setBusyId(id)
    setError('')
    try {
      await action()
      await load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  async function addEntry() {
    if (!newQ.trim() || !newA.trim()) return
    await run('new', async () => {
      await createAnswer(() => getToken(), newQ, newA)
      setNewQ('')
      setNewA('')
      setAdding(false)
    })
  }

  return (
    <section className="bz-card bz-glass">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight text-white">{t.bankTitle}</h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500">{t.bankSub}</p>
        </div>
        <button
          type="button"
          className="bz-btn bz-btn--ghost shrink-0"
          onClick={() => setAdding((v) => !v)}
        >
          {adding ? <X size={14} /> : <Plus size={14} />}
          {adding ? t.bankCancel : t.bankAdd}
        </button>
      </div>

      {adding ? (
        <div className="mt-4 grid gap-2 rounded-xl border border-white/8 bg-white/[0.03] p-3">
          <input
            className="w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-sm text-white outline-none placeholder:text-slate-600 focus:border-violet-400/40"
            placeholder={t.bankAddQuestion}
            value={newQ}
            dir="auto"
            onChange={(event) => setNewQ(event.target.value)}
          />
          <textarea
            className="min-h-20 w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-sm leading-relaxed text-white outline-none placeholder:text-slate-600 focus:border-violet-400/40"
            placeholder={t.bankAddAnswer}
            value={newA}
            dir="auto"
            onChange={(event) => setNewA(event.target.value)}
          />
          <button
            type="button"
            className="bz-btn bz-btn--primary justify-self-start"
            disabled={!newQ.trim() || !newA.trim() || busyId === 'new'}
            onClick={() => void addEntry()}
          >
            {busyId === 'new' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            {t.bankSave}
          </button>
        </div>
      ) : null}

      {error ? <p className="mt-3 text-xs text-rose-300">{error}</p> : null}

      {loading ? (
        <p className="mt-6 text-sm text-slate-500">…</p>
      ) : rows.length === 0 ? (
        <p className="mt-6 text-sm text-slate-500">{t.bankEmpty}</p>
      ) : (
        <ul className="mt-4 grid gap-2.5">
          {rows.map((row) => {
            const draft = drafts[row.id] ?? row.answer
            const dirty = draft.trim() !== row.answer.trim()
            const busy = busyId === row.id
            return (
              <li
                key={row.id}
                className={cn(
                  'rounded-xl border p-3 transition',
                  row.status === 'approved'
                    ? 'border-emerald-400/20 bg-emerald-500/[0.06]'
                    : row.status === 'rejected'
                      ? 'border-white/5 bg-white/[0.015] opacity-60'
                      : 'border-amber-400/20 bg-amber-500/[0.05]',
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                    {intentLabel(t, row.intent)}
                  </span>
                  <span
                    className={cn(
                      'text-[11px] font-semibold',
                      row.status === 'approved'
                        ? 'text-emerald-300'
                        : row.status === 'rejected'
                          ? 'text-slate-500'
                          : 'text-amber-300',
                    )}
                  >
                    {row.status === 'approved'
                      ? t.bankApproved
                      : row.status === 'rejected'
                        ? t.bankRejected
                        : t.bankPending}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {t.bankAsked} {row.hits} {t.bankTimes}
                  </span>
                </div>

                <p className="mt-2 text-sm font-medium leading-snug text-white" dir="auto">
                  {row.question}
                </p>

                {row.variants.length > 1 ? (
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500" dir="auto">
                    {t.bankVariants}: {row.variants.slice(0, 6).join(' · ')}
                  </p>
                ) : null}

                <textarea
                  className="mt-2.5 min-h-16 w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-sm leading-relaxed text-slate-100 outline-none focus:border-violet-400/40"
                  value={draft}
                  dir="auto"
                  onChange={(event) =>
                    setDrafts((prev) => ({ ...prev, [row.id]: event.target.value }))
                  }
                />

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {row.status !== 'approved' || dirty ? (
                    <button
                      type="button"
                      className="bz-btn bz-btn--primary"
                      disabled={busy || !draft.trim()}
                      onClick={() =>
                        void run(row.id, () =>
                          updateAnswer(() => getToken(), row.id, {
                            answer: draft,
                            status: 'approved',
                          }),
                        )
                      }
                    >
                      {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                      {dirty && row.status === 'approved' ? t.bankSave : t.bankApprove}
                    </button>
                  ) : null}

                  {row.status !== 'rejected' ? (
                    <button
                      type="button"
                      className="bz-btn bz-btn--ghost"
                      disabled={busy}
                      onClick={() =>
                        void run(row.id, () =>
                          updateAnswer(() => getToken(), row.id, { status: 'rejected' }),
                        )
                      }
                    >
                      {t.bankReject}
                    </button>
                  ) : null}

                  <button
                    type="button"
                    className="ms-auto inline-flex items-center gap-1.5 text-xs text-slate-500 transition hover:text-rose-300"
                    disabled={busy}
                    onClick={() => void run(row.id, () => deleteAnswer(() => getToken(), row.id))}
                  >
                    <Trash2 size={13} />
                    {t.bankDelete}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
