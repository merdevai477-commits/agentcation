'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '@clerk/nextjs'
import {
  BatteryFull,
  BookOpen,
  Bot,
  Check,
  CheckCheck,
  ChevronLeft,
  GraduationCap,
  Loader2,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  Signal,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Video,
  Wand2,
  Wifi,
} from 'lucide-react'
import {
  EMPTY_STORY,
  fetchBusinessStory,
  previewAgentReply,
  saveBusinessStory,
  type BusinessStory,
} from '@/lib/bizniz/api'
import { DEFAULT_AGENT_SETTINGS, type AgentSettings } from '@/lib/bizniz/agent-settings'
import type { Lang } from '@/lib/copy'
import { cn } from '@/lib/utils'

type Section = 'style' | 'behavior' | 'knowledge' | 'training' | 'advanced'

const copy = {
  en: {
    title: 'Agent Studio',
    sub: 'Shape how your WhatsApp agent talks, what it knows and how it behaves. Test it live before saving.',
    presets: 'Quick presets',
    secStyle: 'Personality',
    secBehavior: 'Behavior',
    secKnowledge: 'Knowledge',
    secTraining: 'Training',
    secAdvanced: 'Advanced',
    dialect: 'Reply language',
    tone: 'Tone',
    length: 'Reply length',
    emoji: 'Emojis',
    address: 'How to address customers',
    speed: 'Reply speed',
    greeting: 'Welcome message (first message only)',
    greetingPh: 'e.g. Welcome to Nour Clinic! How can we help you today?',
    closing: 'Closing call to action',
    closingPh: 'e.g. Want me to book you an appointment?',
    unsure: 'When the agent does not know the answer',
    handoff: 'Team contact (phone / link)',
    handoffPh: 'e.g. 01012345678 or wa.me/2010…',
    outside: 'Outside working hours message',
    outsidePh: 'e.g. We are closed now and will reply first thing tomorrow.',
    tLeads: 'Collect name and phone from interested customers',
    tUpsell: 'Suggest related products or services',
    tPrices: 'Share prices written in Knowledge',
    tName: 'Call customers by their WhatsApp name',
    tInstant: 'Send approved answers word for word (instant, but ignores chat context)',
    businessName: 'Business name',
    hours: 'Working hours',
    hoursPh: 'e.g. Sat–Thu, 10am–10pm',
    pricing: 'Prices and pricing notes',
    pricingPh: 'e.g. Haircut 150 EGP, beard 80 EGP, delivery free over 500 EGP',
    services: 'Services and products',
    servicesPh: 'Add a service and press Enter',
    faqs: 'Frequently asked questions',
    faqQ: 'Customer question',
    faqA: 'Answer the agent should give',
    examples: 'Training examples',
    examplesHint: 'Teach exact replies: when a customer says X, reply with Y. Delete any example anytime.',
    exCustomer: 'Customer says…',
    exReply: 'Agent replies…',
    samples: 'Style samples',
    samplesHint: 'Sentences that show the voice you want.',
    samplesPh: 'Add a sample reply and press Enter',
    doNot: 'Never do',
    doNotPh: 'e.g. Never promise delivery times',
    prompt: 'Full agent instructions',
    promptHint: 'Your own system prompt. It is followed together with all settings above.',
    clearPrompt: 'Clear instructions',
    add: 'Add',
    delete: 'Delete',
    clearAll: 'Delete all',
    confirmClear: 'Delete all items in this list?',
    filter: 'Search…',
    empty: 'Nothing here yet.',
    unsaved: 'You have unsaved changes',
    allSaved: 'All changes saved',
    discard: 'Discard',
    save: 'Save changes',
    saving: 'Saving…',
    saved: 'Saved. Live WhatsApp replies now use these settings.',
    testTitle: 'Test your agent',
    testHint: 'Uses the settings on the left, even before saving.',
    testPh: 'Write as a customer…',
    testReset: 'New chat',
    testEmpty: 'Send a message like a customer would, e.g. “Hi, how much is…?”',
    thinking: 'Typing…',
    loadError: 'Could not load your agent settings.',
    chars: 'characters',
  },
  ar: {
    title: 'استوديو الإيجنت',
    sub: 'تحكم في طريقة كلام إيجنت واتساب، والمعلومات اللي يعرفها، وتصرفه مع العملاء. جربه مباشرة قبل الحفظ.',
    presets: 'إعدادات جاهزة',
    secStyle: 'الشخصية',
    secBehavior: 'التصرف',
    secKnowledge: 'المعلومات',
    secTraining: 'التدريب',
    secAdvanced: 'متقدم',
    dialect: 'لغة الرد',
    tone: 'النبرة',
    length: 'طول الرد',
    emoji: 'الإيموجي',
    address: 'طريقة مخاطبة العميل',
    speed: 'سرعة الرد',
    greeting: 'رسالة الترحيب (أول رسالة بس)',
    greetingPh: 'مثال: أهلاً بيك في عيادة نور! نقدر نساعدك إزاي؟',
    closing: 'جملة الختام (دعوة لاتخاذ إجراء)',
    closingPh: 'مثال: تحب أحجزلك ميعاد؟',
    unsure: 'لما الإيجنت ميعرفش الإجابة',
    handoff: 'رقم أو لينك التواصل مع الفريق',
    handoffPh: 'مثال: 01012345678 أو wa.me/2010…',
    outside: 'رسالة خارج مواعيد العمل',
    outsidePh: 'مثال: إحنا قافلين دلوقتي وهنرد عليك أول ما نفتح الصبح.',
    tLeads: 'اطلب الاسم ورقم الموبايل من العميل المهتم',
    tUpsell: 'اقترح منتجات أو خدمات مرتبطة',
    tPrices: 'اذكر الأسعار المكتوبة في المعلومات',
    tName: 'نادي العميل باسمه على واتساب',
    tInstant: 'ابعت الإجابة المعتمدة زي ما هي (رد فوري، بس من غير مراعاة سياق الكلام)',
    businessName: 'اسم النشاط',
    hours: 'مواعيد العمل',
    hoursPh: 'مثال: السبت للخميس، من 10 الصبح لـ 10 بالليل',
    pricing: 'الأسعار وملاحظاتها',
    pricingPh: 'مثال: الحلاقة 150 جنيه، الدقن 80، التوصيل مجاني فوق 500',
    services: 'الخدمات والمنتجات',
    servicesPh: 'اكتب خدمة واضغط Enter',
    faqs: 'الأسئلة الشائعة',
    faqQ: 'سؤال العميل',
    faqA: 'الإجابة اللي الإيجنت يقولها',
    examples: 'أمثلة التدريب',
    examplesHint: 'علّم الإيجنت ردود محددة: لما العميل يقول كذا، رد بكذا. تقدر تحذف أي مثال في أي وقت.',
    exCustomer: 'العميل يقول…',
    exReply: 'الإيجنت يرد…',
    samples: 'أمثلة لأسلوب الكلام',
    samplesHint: 'جمل توضح الأسلوب اللي عايزه.',
    samplesPh: 'اكتب رد كمثال واضغط Enter',
    doNot: 'ممنوعات',
    doNotPh: 'مثال: متوعدش العميل بميعاد توصيل',
    prompt: 'تعليمات الإيجنت الكاملة',
    promptHint: 'البرومبت الخاص بيك. بيتنفذ مع كل الإعدادات اللي فوق.',
    clearPrompt: 'امسح التعليمات',
    add: 'إضافة',
    delete: 'حذف',
    clearAll: 'احذف الكل',
    confirmClear: 'تحذف كل العناصر في القائمة دي؟',
    filter: 'بحث…',
    empty: 'مفيش حاجة هنا لسه.',
    unsaved: 'فيه تعديلات مش محفوظة',
    allSaved: 'كل التعديلات محفوظة',
    discard: 'تراجع',
    save: 'احفظ التعديلات',
    saving: 'بيحفظ…',
    saved: 'اتحفظ. ردود واتساب دلوقتي بتستخدم الإعدادات دي.',
    testTitle: 'جرّب الإيجنت',
    testHint: 'بيستخدم الإعدادات اللي على الشمال حتى قبل الحفظ.',
    testPh: 'اكتب كأنك عميل…',
    testReset: 'محادثة جديدة',
    testEmpty: 'ابعت رسالة زي العميل، مثلاً: “السلام عليكم، بكام…؟”',
    thinking: 'بيكتب…',
    loadError: 'مقدرناش نحمّل إعدادات الإيجنت.',
    chars: 'حرف',
  },
} as const

type T = Record<keyof (typeof copy)['en'], string>

const OPTION_LABELS = {
  en: {
    dialect: {
      auto: 'Match customer',
      egyptian_colloquial: 'Egyptian',
      gulf: 'Gulf',
      levantine: 'Levantine',
      msa: 'Standard Arabic',
      english: 'English',
    },
    tone: { friendly_support: 'Friendly', sales: 'Sales', formal: 'Formal', playful: 'Playful', luxury: 'Luxury' },
    replyLength: { short: 'Short', medium: 'Medium', detailed: 'Detailed' },
    emoji: { none: 'None', light: 'Light', expressive: 'Expressive' },
    addressStyle: { casual: 'Casual (you)', respectful: 'Respectful (sir / madam)' },
    replySpeed: { instant: 'Instant', natural: 'Human-like typing' },
    unsureAction: { ask: 'Ask a clarifying question', handoff: 'Say the team will reply', contact: 'Share team contact' },
  },
  ar: {
    dialect: {
      auto: 'زي العميل',
      egyptian_colloquial: 'مصري',
      gulf: 'خليجي',
      levantine: 'شامي',
      msa: 'فصحى',
      english: 'إنجليزي',
    },
    tone: { friendly_support: 'ودود', sales: 'بيّاع', formal: 'رسمي', playful: 'مرح', luxury: 'راقي' },
    replyLength: { short: 'قصير', medium: 'متوسط', detailed: 'مفصل' },
    emoji: { none: 'بدون', light: 'قليل', expressive: 'كتير' },
    addressStyle: { casual: 'عادي (انت)', respectful: 'باحترام (حضرتك)' },
    replySpeed: { instant: 'فوري', natural: 'كتابة طبيعية' },
    unsureAction: { ask: 'يسأل سؤال توضيحي', handoff: 'يقول إن الفريق هيرد', contact: 'يدي رقم التواصل' },
  },
} as const

type Preset = {
  id: string
  icon: string
  label: Record<Lang, string>
  desc: Record<Lang, string>
  tone: string
  settings: Partial<AgentSettings>
}

const PRESETS: Preset[] = [
  {
    id: 'support',
    icon: '🤝',
    label: { en: 'Friendly support', ar: 'دعم ودود' },
    desc: { en: 'Warm, short and helpful', ar: 'لطيف ومختصر ومساعد' },
    tone: 'friendly_support',
    settings: { replyLength: 'short', emoji: 'light', addressStyle: 'casual', upsell: false, collectLeads: false },
  },
  {
    id: 'sales',
    icon: '🚀',
    label: { en: 'Sales closer', ar: 'بيّاع شاطر' },
    desc: { en: 'Pushes toward an order', ar: 'يقنع العميل ويقفل البيعة' },
    tone: 'sales',
    settings: { replyLength: 'medium', emoji: 'light', addressStyle: 'casual', upsell: true, collectLeads: true },
  },
  {
    id: 'formal',
    icon: '🏛️',
    label: { en: 'Formal & concise', ar: 'رسمي ومختصر' },
    desc: { en: 'Clinics, firms, services', ar: 'عيادات وشركات وخدمات' },
    tone: 'formal',
    settings: { replyLength: 'short', emoji: 'none', addressStyle: 'respectful', upsell: false },
  },
  {
    id: 'luxury',
    icon: '✨',
    label: { en: 'Luxury concierge', ar: 'كونسيرج راقي' },
    desc: { en: 'Premium, calm, refined', ar: 'فخم وهادي وراقي' },
    tone: 'luxury',
    settings: { replyLength: 'medium', emoji: 'none', addressStyle: 'respectful', upsell: true },
  },
]

function withDefaults(story: BusinessStory): BusinessStory {
  return {
    ...EMPTY_STORY,
    ...story,
    settings: { ...DEFAULT_AGENT_SETTINGS, ...(story.settings || {}) },
    examples: story.examples || [],
  }
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="bz-studio-field">
      <span className="bz-studio-label">{label}</span>
      {children}
      {hint ? <p className="bz-hint mt-1.5">{hint}</p> : null}
    </div>
  )
}

function Choice<V extends string>({
  value,
  options,
  onChange,
}: {
  value: V
  options: Record<V, string>
  onChange: (v: V) => void
}) {
  return (
    <div className="bz-studio-choices" role="radiogroup">
      {(Object.keys(options) as V[]).map((key) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          className={cn('bz-pill', value === key && 'is-active')}
          onClick={() => onChange(key)}
        >
          {options[key]}
        </button>
      ))}
    </div>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="bz-studio-toggle"
      onClick={() => onChange(!checked)}
    >
      <span>{label}</span>
      <span className={cn('bz-studio-switch', checked && 'is-on')} aria-hidden />
    </button>
  )
}

function ListHead({
  title,
  count,
  hint,
  onClear,
  t,
}: {
  title: string
  count: number
  hint?: string
  onClear?: () => void
  t: T
}) {
  return (
    <div className="bz-studio-listhead">
      <div>
        <h4>
          {title} <span className="bz-studio-count">{count}</span>
        </h4>
        {hint ? <p className="bz-hint mt-1">{hint}</p> : null}
      </div>
      {count > 0 && onClear ? (
        <button
          type="button"
          className="bz-studio-textbtn"
          onClick={() => {
            if (window.confirm(t.confirmClear)) onClear()
          }}
        >
          {t.clearAll}
        </button>
      ) : null}
    </div>
  )
}

function StringList({
  title,
  hint,
  placeholder,
  items,
  onChange,
  t,
  chips,
}: {
  title: string
  hint?: string
  placeholder: string
  items: string[]
  onChange: (next: string[]) => void
  t: T
  chips?: boolean
}) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const v = draft.trim()
    if (!v || items.includes(v)) return
    onChange([...items, v])
    setDraft('')
  }
  return (
    <div className="bz-studio-block">
      <ListHead title={title} hint={hint} count={items.length} onClear={() => onChange([])} t={t} />
      {chips ? (
        <div className="bz-studio-chips">
          {items.map((item) => (
            <span key={item} className="bz-studio-chip">
              {item}
              <button
                type="button"
                aria-label={`${t.delete} ${item}`}
                onClick={() => onChange(items.filter((x) => x !== item))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : (
        <ul className="bz-studio-items">
          {items.map((item, i) => (
            <li key={i} className="bz-studio-item">
              <input
                className="bz-input"
                value={item}
                onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
              />
              <button
                type="button"
                className="bz-studio-icon"
                aria-label={t.delete}
                onClick={() => onChange(items.filter((_, j) => j !== i))}
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="bz-studio-add">
        <input
          className="bz-input"
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
        />
        <button type="button" className="bz-btn bz-btn--ghost" onClick={add} disabled={!draft.trim()}>
          <Plus size={15} />
          {t.add}
        </button>
      </div>
    </div>
  )
}

function PairList({
  title,
  hint,
  items,
  labels,
  onChange,
  t,
}: {
  title: string
  hint?: string
  items: { a: string; b: string }[]
  labels: [string, string]
  onChange: (next: { a: string; b: string }[]) => void
  t: T
}) {
  const [draft, setDraft] = useState({ a: '', b: '' })
  const [query, setQuery] = useState('')
  const visible = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      const q = query.trim().toLowerCase()
      return !q || item.a.toLowerCase().includes(q) || item.b.toLowerCase().includes(q)
    })
  const update = (index: number, patch: Partial<{ a: string; b: string }>) =>
    onChange(items.map((x, j) => (j === index ? { ...x, ...patch } : x)))
  const add = () => {
    if (!draft.a.trim() || !draft.b.trim()) return
    onChange([...items, { a: draft.a.trim(), b: draft.b.trim() }])
    setDraft({ a: '', b: '' })
  }

  return (
    <div className="bz-studio-block">
      <ListHead title={title} hint={hint} count={items.length} onClear={() => onChange([])} t={t} />
      {items.length > 4 ? (
        <label className="bz-studio-search">
          <Search size={14} />
          <input value={query} placeholder={t.filter} onChange={(e) => setQuery(e.target.value)} />
        </label>
      ) : null}
      <ul className="bz-studio-pairs">
        {visible.map(({ item, index }) => (
          <li key={index} className="bz-studio-pair">
            <div className="bz-studio-pair__fields">
              <label>
                <span>{labels[0]}</span>
                <textarea
                  className="bz-input"
                  rows={1}
                  value={item.a}
                  onChange={(e) => update(index, { a: e.target.value })}
                />
              </label>
              <label>
                <span>{labels[1]}</span>
                <textarea
                  className="bz-input"
                  rows={2}
                  value={item.b}
                  onChange={(e) => update(index, { b: e.target.value })}
                />
              </label>
            </div>
            <button
              type="button"
              className="bz-studio-icon"
              aria-label={t.delete}
              onClick={() => onChange(items.filter((_, j) => j !== index))}
            >
              <Trash2 size={15} />
            </button>
          </li>
        ))}
      </ul>
      {items.length === 0 ? <p className="bz-studio-empty">{t.empty}</p> : null}
      <div className="bz-studio-pair bz-studio-pair--new">
        <div className="bz-studio-pair__fields">
          <label>
            <span>{labels[0]}</span>
            <textarea
              className="bz-input"
              rows={1}
              value={draft.a}
              onChange={(e) => setDraft((d) => ({ ...d, a: e.target.value }))}
            />
          </label>
          <label>
            <span>{labels[1]}</span>
            <textarea
              className="bz-input"
              rows={2}
              value={draft.b}
              onChange={(e) => setDraft((d) => ({ ...d, b: e.target.value }))}
            />
          </label>
        </div>
        <button
          type="button"
          className="bz-btn bz-btn--ghost self-end"
          onClick={add}
          disabled={!draft.a.trim() || !draft.b.trim()}
        >
          <Plus size={15} />
          {t.add}
        </button>
      </div>
    </div>
  )
}

type TestTurn = { role: 'user' | 'assistant'; content: string; at: string }

function clockNow() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function TestChat({ story, t, lang }: { story: BusinessStory; t: T; lang: Lang }) {
  const { getToken } = useAuth()
  const [turns, setTurns] = useState<TestTurn[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' })
  }, [turns, busy])

  const send = async () => {
    const text = draft.trim()
    if (!text || busy) return
    const next = [...turns, { role: 'user' as const, content: text, at: clockNow() }]
    setTurns(next)
    setDraft('')
    setBusy(true)
    setError(null)
    try {
      const reply = await previewAgentReply(
        () => getToken(),
        story,
        next.map(({ role, content }) => ({ role, content })),
      )
      setTurns([...next, { role: 'assistant', content: reply, at: clockNow() }])
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const ar = lang === 'ar'
  const brand = story.businessName.trim() || (ar ? 'البيزنس بتاعك' : 'Your business')
  const presence = busy ? (ar ? 'بيكتب…' : 'typing…') : ar ? 'متصل الآن' : 'online'

  return (
    <aside className="bz-studio-test">
      <div className="bz-studio-test__cap">
        <div>
          <h3>{t.testTitle}</h3>
          <p>{t.testHint}</p>
        </div>
        <button
          type="button"
          className="bz-studio-textbtn"
          onClick={() => {
            setTurns([])
            setError(null)
          }}
          disabled={!turns.length}
        >
          <RotateCcw size={13} />
          {t.testReset}
        </button>
      </div>

      <div className="bz-phone">
        <div className="bz-phone__screen" dir={ar ? 'rtl' : 'ltr'}>
          <span className="bz-phone__notch" aria-hidden />
          <div className="bz-phone__status" aria-hidden>
            <span>{clockNow()}</span>
            <span>
              <Signal size={11} />
              <Wifi size={11} />
              <BatteryFull size={13} />
            </span>
          </div>

          <div className="bz-phone__bar">
            <ChevronLeft size={18} className={cn('text-[#8696a0]', ar && 'rotate-180')} aria-hidden />
            <span className="bz-phone__avatar" aria-hidden>
              {brand.slice(0, 1).toUpperCase()}
            </span>
            <span className="bz-phone__who">
              <strong>{brand}</strong>
              <span>{presence}</span>
            </span>
            <span className="bz-phone__bar-icons" aria-hidden>
              <Video size={15} />
              <Phone size={15} />
            </span>
          </div>

          <div className="bz-phone__chat">
            {turns.length === 0 && !busy ? (
              <p className="bz-studio-empty">{t.testEmpty}</p>
            ) : (
              <span className="bz-phone__day">{ar ? 'النهاردة' : 'Today'}</span>
            )}
            {turns.map((turn, i) => (
              <div key={i} className={cn('bz-studio-bubble', turn.role === 'user' ? 'is-customer' : 'is-agent')}>
                {turn.content}
                <span className="bz-studio-bubble__meta">
                  {turn.at}
                  {turn.role === 'user' ? <CheckCheck size={12} /> : null}
                </span>
              </div>
            ))}
            {busy ? (
              <div className="bz-studio-bubble is-agent is-typing">
                <Loader2 size={13} className="animate-spin" /> {t.thinking}
              </div>
            ) : null}
            {error ? <p className="bz-studio-error">{error}</p> : null}
            <div ref={endRef} />
          </div>

          <form
            className="bz-phone__compose"
            onSubmit={(e) => {
              e.preventDefault()
              void send()
            }}
          >
            <input
              className="bz-phone__input"
              value={draft}
              placeholder={t.testPh}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" className="bz-phone__send" disabled={busy || !draft.trim()} aria-label="Send">
              <Send size={15} />
            </button>
          </form>
        </div>
      </div>
    </aside>
  )
}

export function AgentStudio({ lang, externalStory }: { lang: Lang; externalStory?: BusinessStory | null }) {
  const t = copy[lang]
  const o = OPTION_LABELS[lang]
  const { getToken, isSignedIn } = useAuth()
  const tokenFn = useCallback(() => getToken(), [getToken])
  const [story, setStory] = useState<BusinessStory>(withDefaults(EMPTY_STORY))
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(withDefaults(EMPTY_STORY)))
  const [section, setSection] = useState<Section>('style')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const adopt = useCallback((next: BusinessStory) => {
    const full = withDefaults(next)
    setStory(full)
    setSavedJson(JSON.stringify(full))
  }, [])

  useEffect(() => {
    if (!isSignedIn) return
    let cancelled = false
    fetchBusinessStory(tokenFn)
      .then((s) => {
        if (!cancelled) adopt(s)
      })
      .catch(() => {
        if (!cancelled) setNotice(t.loadError)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isSignedIn, tokenFn, adopt, t.loadError])

  useEffect(() => {
    if (externalStory) adopt(externalStory)
  }, [externalStory, adopt])

  const dirty = useMemo(() => JSON.stringify(story) !== savedJson, [story, savedJson])

  const set = <K extends keyof BusinessStory>(key: K, value: BusinessStory[K]) => {
    const prev = story[key]
    const next = { ...story, [key]: value }
    setStory(next)
    // Deleting trained data takes effect on live replies right away.
    if (Array.isArray(prev) && Array.isArray(value) && value.length < prev.length) void save(next)
  }
  const setOpt = <K extends keyof AgentSettings>(key: K, value: AgentSettings[K]) =>
    setStory((s) => ({ ...s, settings: { ...s.settings, [key]: value } }))

  const save = async (target: BusinessStory = story) => {
    setSaving(true)
    setNotice(null)
    try {
      adopt(await saveBusinessStory(tokenFn, target))
      setNotice(t.saved)
    } catch (err) {
      setNotice((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const dialectValue = (story.dialect in o.dialect ? story.dialect : 'auto') as keyof typeof o.dialect

  const activePreset = PRESETS.find(
    (p) =>
      p.tone === story.tone &&
      Object.entries(p.settings).every(([k, v]) => story.settings[k as keyof AgentSettings] === v),
  )?.id

  const sections: { id: Section; label: string; icon: typeof Bot; count?: number }[] = [
    { id: 'style', label: t.secStyle, icon: Sparkles },
    { id: 'behavior', label: t.secBehavior, icon: SlidersHorizontal },
    { id: 'knowledge', label: t.secKnowledge, icon: BookOpen, count: story.services.length + story.faqs.length },
    {
      id: 'training',
      label: t.secTraining,
      icon: GraduationCap,
      count: story.examples.length + story.sampleReplies.length + story.doNot.length,
    },
    { id: 'advanced', label: t.secAdvanced, icon: Settings2 },
  ]

  return (
    <section className="bz-studio">
      <div className="bz-studio-head">
        <div className="flex items-start gap-3">
          <span className="bz-studio-head__icon">
            <Wand2 size={18} />
          </span>
          <div>
            <h2>{t.title}</h2>
            <p>{t.sub}</p>
          </div>
        </div>
      </div>

      <div className="bz-studio-presets">
        <span className="bz-studio-label">{t.presets}</span>
        <div className="bz-studio-presets__grid">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={cn('bz-studio-preset', activePreset === p.id && 'is-active')}
              onClick={() =>
                setStory((s) => ({ ...s, tone: p.tone, settings: { ...s.settings, ...p.settings } }))
              }
            >
              <span className="bz-studio-preset__icon" aria-hidden>
                {p.icon}
              </span>
              <span className="bz-studio-preset__label">{p.label[lang]}</span>
              <span className="bz-studio-preset__desc">{p.desc[lang]}</span>
              {activePreset === p.id ? <Check size={14} className="bz-studio-preset__check" /> : null}
            </button>
          ))}
        </div>
      </div>

      <div className="bz-studio-grid">
        <div className="bz-card bz-glass bz-studio-editor">
          <nav className="bz-studio-tabs" aria-label={t.title}>
            {sections.map((s) => {
              const Icon = s.icon
              return (
                <button
                  key={s.id}
                  type="button"
                  className={cn('bz-studio-tab', section === s.id && 'is-active')}
                  onClick={() => setSection(s.id)}
                >
                  <Icon size={15} />
                  {s.label}
                  {s.count ? <span className="bz-studio-count">{s.count}</span> : null}
                </button>
              )
            })}
          </nav>

          {loading ? (
            <div className="grid min-h-[240px] place-items-center text-slate-500">
              <Loader2 className="animate-spin" size={20} />
            </div>
          ) : (
            <div className="bz-studio-panel">
              {section === 'style' ? (
                <>
                  <Field label={t.dialect}>
                    <Choice
                      value={dialectValue}
                      options={o.dialect}
                      onChange={(v) => setStory((s) => ({ ...s, dialect: v, replyLanguage: v }))}
                    />
                  </Field>
                  <Field label={t.tone}>
                    <Choice
                      value={(story.tone in o.tone ? story.tone : 'friendly_support') as keyof typeof o.tone}
                      options={o.tone}
                      onChange={(v) => set('tone', v)}
                    />
                  </Field>
                  <Field label={t.length}>
                    <Choice value={story.settings.replyLength} options={o.replyLength} onChange={(v) => setOpt('replyLength', v)} />
                  </Field>
                  <Field label={t.emoji}>
                    <Choice value={story.settings.emoji} options={o.emoji} onChange={(v) => setOpt('emoji', v)} />
                  </Field>
                  <Field label={t.address}>
                    <Choice value={story.settings.addressStyle} options={o.addressStyle} onChange={(v) => setOpt('addressStyle', v)} />
                  </Field>
                  <Field label={t.speed}>
                    <Choice value={story.settings.replySpeed} options={o.replySpeed} onChange={(v) => setOpt('replySpeed', v)} />
                  </Field>
                </>
              ) : null}

              {section === 'behavior' ? (
                <>
                  <Field label={t.greeting}>
                    <textarea
                      className="bz-input"
                      rows={2}
                      value={story.settings.greeting}
                      placeholder={t.greetingPh}
                      onChange={(e) => setOpt('greeting', e.target.value)}
                    />
                  </Field>
                  <Field label={t.closing}>
                    <input
                      className="bz-input"
                      value={story.settings.closingCta}
                      placeholder={t.closingPh}
                      onChange={(e) => setOpt('closingCta', e.target.value)}
                    />
                  </Field>
                  <Field label={t.unsure}>
                    <Choice value={story.settings.unsureAction} options={o.unsureAction} onChange={(v) => setOpt('unsureAction', v)} />
                  </Field>
                  <Field label={t.handoff}>
                    <input
                      className="bz-input"
                      value={story.settings.handoffContact}
                      placeholder={t.handoffPh}
                      onChange={(e) => setOpt('handoffContact', e.target.value)}
                    />
                  </Field>
                  <Field label={t.outside}>
                    <textarea
                      className="bz-input"
                      rows={2}
                      value={story.settings.outsideHoursMessage}
                      placeholder={t.outsidePh}
                      onChange={(e) => setOpt('outsideHoursMessage', e.target.value)}
                    />
                  </Field>
                  <div className="bz-studio-toggles">
                    <Toggle label={t.tLeads} checked={story.settings.collectLeads} onChange={(v) => setOpt('collectLeads', v)} />
                    <Toggle label={t.tUpsell} checked={story.settings.upsell} onChange={(v) => setOpt('upsell', v)} />
                    <Toggle label={t.tPrices} checked={story.settings.sharePrices} onChange={(v) => setOpt('sharePrices', v)} />
                    <Toggle label={t.tName} checked={story.settings.useCustomerName} onChange={(v) => setOpt('useCustomerName', v)} />
                    <Toggle label={t.tInstant} checked={story.settings.instantAnswers} onChange={(v) => setOpt('instantAnswers', v)} />
                  </div>
                </>
              ) : null}

              {section === 'knowledge' ? (
                <>
                  <div className="bz-studio-row">
                    <Field label={t.businessName}>
                      <input className="bz-input" value={story.businessName} onChange={(e) => set('businessName', e.target.value)} />
                    </Field>
                    <Field label={t.hours}>
                      <input
                        className="bz-input"
                        value={story.hours}
                        placeholder={t.hoursPh}
                        onChange={(e) => set('hours', e.target.value)}
                      />
                    </Field>
                  </div>
                  <Field label={t.pricing}>
                    <textarea
                      className="bz-input"
                      rows={3}
                      value={story.pricingNotes}
                      placeholder={t.pricingPh}
                      onChange={(e) => set('pricingNotes', e.target.value)}
                    />
                  </Field>
                  <StringList
                    title={t.services}
                    placeholder={t.servicesPh}
                    items={story.services}
                    onChange={(v) => set('services', v)}
                    t={t}
                    chips
                  />
                  <PairList
                    title={t.faqs}
                    labels={[t.faqQ, t.faqA]}
                    items={story.faqs.map((f) => ({ a: f.q, b: f.a }))}
                    onChange={(v) => set('faqs', v.map((x) => ({ q: x.a, a: x.b })))}
                    t={t}
                  />
                </>
              ) : null}

              {section === 'training' ? (
                <>
                  <PairList
                    title={t.examples}
                    hint={t.examplesHint}
                    labels={[t.exCustomer, t.exReply]}
                    items={story.examples.map((e) => ({ a: e.customer, b: e.reply }))}
                    onChange={(v) => set('examples', v.map((x) => ({ customer: x.a, reply: x.b })))}
                    t={t}
                  />
                  <StringList
                    title={t.samples}
                    hint={t.samplesHint}
                    placeholder={t.samplesPh}
                    items={story.sampleReplies}
                    onChange={(v) => set('sampleReplies', v)}
                    t={t}
                  />
                  <StringList
                    title={t.doNot}
                    placeholder={t.doNotPh}
                    items={story.doNot}
                    onChange={(v) => set('doNot', v)}
                    t={t}
                  />
                </>
              ) : null}

              {section === 'advanced' ? (
                <Field label={t.prompt} hint={t.promptHint}>
                  <textarea
                    className="bz-input bz-studio-prompt"
                    rows={14}
                    value={story.agentPrompt || ''}
                    onChange={(e) => set('agentPrompt', e.target.value)}
                  />
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="bz-hint">
                      {(story.agentPrompt || '').length.toLocaleString()} {t.chars}
                    </span>
                    <button
                      type="button"
                      className="bz-studio-textbtn"
                      disabled={!story.agentPrompt}
                      onClick={() => {
                        const next = { ...story, agentPrompt: '' }
                        setStory(next)
                        void save(next)
                      }}
                    >
                      <Trash2 size={13} />
                      {t.clearPrompt}
                    </button>
                  </div>
                </Field>
              ) : null}
            </div>
          )}

          <div className={cn('bz-studio-savebar', dirty && 'is-dirty')}>
            <span className="text-xs">
              {notice && !dirty ? (
                notice
              ) : dirty ? (
                t.unsaved
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <Check size={13} /> {t.allSaved}
                </span>
              )}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                className="bz-btn bz-btn--ghost"
                disabled={!dirty || saving}
                onClick={() => setStory(JSON.parse(savedJson))}
              >
                {t.discard}
              </button>
              <button type="button" className="bz-btn bz-btn--primary" disabled={!dirty || saving} onClick={() => void save()}>
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                {saving ? t.saving : t.save}
              </button>
            </div>
          </div>
        </div>

        <TestChat story={story} t={t} lang={lang} />
      </div>
    </section>
  )
}
