import type { Lang } from '@/lib/copy'
import type { DevuseStepOutcomeView, DevuseTaskView } from '@/lib/desktop-bridge'

export type DevuseVariant = 'dave' | 'bizniz'

export type DevuseModeId = 'assistant' | 'planner' | 'debugger' | 'computer'

export interface DevuseStepView {
  taskId: string
  label: string
  stepIndex: number
  totalSteps: number
  status: 'running' | 'done' | 'failed'
  elapsedMs: number
  strategy?: string
  outcome?: DevuseStepOutcomeView
}

export interface DevuseRunState {
  commandId: string
  armingRemainingMs?: number
  plan?: DevuseTaskView[]
  steps: DevuseStepView[]
  question?: { text: string; options: string[]; answered?: string }
  confirmation?: { action: string; risk: 'low' | 'high'; decision?: boolean }
  describeResult?: { text: string; thumbnailDataUrl?: string }
  result?: { ok: boolean; summary: string }
}

export interface DevuseMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  isPlaceholder?: boolean
  runState?: DevuseRunState
}

export interface DevuseThread {
  id: string
  title: string
  mode: DevuseModeId
  updatedAt: string
  messages: DevuseMessage[]
}

export const DEVUSE_MODES: Record<
  DevuseModeId,
  {
    en: { label: string; hint: string }
    ar: { label: string; hint: string }
  }
> = {
  assistant: {
    en: { label: 'General Agent', hint: 'Tasks, workflows & workspace Q&A' },
    ar: { label: 'مساعد عام', hint: 'المهام وسير العمل وأسئلة مساحة العمل' },
  },
  planner: {
    en: { label: 'Planner', hint: 'Break down goals into clear steps' },
    ar: { label: 'مخطط', hint: 'تقسيم الأهداف إلى خطوات واضحة' },
  },
  debugger: {
    en: { label: 'Inspector', hint: 'Analyze logs, payloads & edge cases' },
    ar: { label: 'فاحص', hint: 'تحليل اللوجات والبيانات والحالات الخاصة' },
  },
  computer: {
    en: { label: 'Computer', hint: 'Control desktop apps & windows (Desktop app only)' },
    ar: { label: 'الكمبيوتر', hint: 'التحكم في تطبيقات ونوافذ الجهاز (تطبيق الديسكتوب فقط)' },
  },
}

export function formatOutcomeMessage(
  outcome: DevuseStepOutcomeView | undefined,
  lang: Lang,
): string | null {
  if (!outcome) return null
  if (outcome.fallback === 'open_url') {
    return lang === 'ar'
      ? 'تم الفتح كموقع ويب لأن التطبيق لم يبدأ'
      : "opened as a website because the app didn't start"
  }
  if (outcome.launched && outcome.foreground && outcome.ready) {
    return lang === 'ar' ? 'تم الفتح وفي المقدمة' : 'opened and in front'
  }
  if (outcome.launched && !outcome.foreground) {
    return lang === 'ar'
      ? 'تم الفتح ولكن تعذر جلبه للمقدمة'
      : "opened but couldn't bring it to the front"
  }
  if (!outcome.launched) {
    const reason = outcome.reason || (lang === 'ar' ? 'سبب غير معروف' : 'unknown error')
    return lang === 'ar' ? `فشل: ${reason}` : `failed: ${reason}`
  }
  return null
}

export function devuseCopy(lang: Lang) {
  if (lang === 'ar') {
    return {
      title: 'Devuse',
      subtitle: 'مساحة محادثة الوكيل الذكي — والتحكم بالكمبيوتر في تطبيق الديسكتوب',
      uiReadyBadge: 'واجهة جاهزة',
      computerActiveBadge: 'التحكم بالكمبيوتر',
      noBackendNotice: 'معاينة المكونات فقط — لا يوجد رد حقيقي من الخادم حالياً.',
      computerNotice: 'وضع الكمبيوتر نشط — أوقف التنفيذ في أي وقت عبر Ctrl+Shift+X.',
      desktopOnlyError: 'جهاز الكمبيوتر غير متصل حالياً — افتح تطبيق Agentication Desktop على جهازك لتتمكن من التحكم فيه من الموبايل.',
      unsupportedApiError: 'إصدار تطبيق الديسكتوب غير متوافق — يرجى تحديث التطبيق.',
      describeScreenBtn: 'وصف الشاشة',
      describeScreenPrompt: 'اوصف الشاشة',
      stopBtn: 'إيقاف (Ctrl+Shift+X)',
      cancelBtn: 'إلغاء',
      approveBtn: 'موافقة',
      rejectBtn: 'رفض',
      newChat: 'محادثة جديدة',
      historyTitle: 'المحادثات',
      emptyHistory: 'ابدأ محادثة جديدة من الأسفل.',
      clearChat: 'مسح المحادثة',
      toggleThreads: 'المحادثات',
      welcomeTitle: 'أهلاً بك في Devuse',
      welcomeBody:
        'اختر الوضع المناسب: الأوضاع الثلاثة الأولى لمعاينة المحادثة، ووضع "الكمبيوتر" لتشغيل الأوامر الحقيقية داخل تطبيق الديسكتوب.',
      placeholder: 'اكتب رسالتك لـ Devuse… (Enter للإرسال، Shift+Enter لسطر جديد)',
      computerPlaceholder: 'اكتب أمراً للكمبيوتر (مثال: افتح كرسر وريل واي وشات جي بي تي)…',
      send: 'إرسال',
      copy: 'نسخ',
      copied: 'تم النسخ',
      you: 'أنت',
      agent: 'Devuse Agent',
      pendingReplyTitle: 'تم استلام رسالتك في الواجهة',
      pendingReplyBody:
        'هذه معاينة لواجهة Devuse فقط — لم يتم تفعيل الرد الحقيقي من الخادم بعد.',
      prompts: [
        'لخّص حالة مساحة العمل الحالية والخطوات المقترحة',
        'ساعدني في إعداد خطة عمل منظمة للمشروع',
        'راجع آخر التنبيهات واقترح أولويات التنفيذ',
      ],
      computerPrompts: [
        'افتح المفكرة',
        'افتح كرسر وريل واي وشات جي بي تي',
        'افتح شات جي بي تي',
      ],
      sampleThreadTitle: 'مساحة عمل Devuse',
    }
  }

  return {
    title: 'Devuse',
    subtitle: 'AI agent chat workspace — with native Computer Use in the desktop app',
    uiReadyBadge: 'UI Preview',
    computerActiveBadge: 'Computer Mode',
    noBackendNotice: 'Component preview only — live agent replies are not connected yet.',
    computerNotice: 'Computer mode active — emergency stop anytime with Ctrl+Shift+X.',
    desktopOnlyError: 'Desktop offline — open Agentication Desktop on your PC to control it from mobile or web.',
    unsupportedApiError: 'Desktop app API version is unsupported — please update the app.',
    describeScreenBtn: 'Describe screen',
    describeScreenPrompt: 'describe screen',
    stopBtn: 'Stop (Ctrl+Shift+X)',
    cancelBtn: 'Cancel',
    approveBtn: 'Approve',
    rejectBtn: 'Reject',
    newChat: 'New chat',
    historyTitle: 'Conversations',
    emptyHistory: 'Start a new conversation below.',
    clearChat: 'Clear chat',
    toggleThreads: 'Threads',
    welcomeTitle: 'Welcome to Devuse',
    welcomeBody:
      'Pick a mode below: the first three modes are UI previews, and Computer mode runs real desktop commands inside Agentication Desktop.',
    placeholder: 'Message Devuse… (Enter to send, Shift+Enter for new line)',
    computerPlaceholder: 'Type a computer command (e.g. open notepad, cursor)…',
    send: 'Send',
    copy: 'Copy',
    copied: 'Copied',
    you: 'You',
    agent: 'Devuse Agent',
    pendingReplyTitle: 'Message staged in UI',
    pendingReplyBody:
      'This is a UI preview of Devuse — live agent responses are not wired yet.',
    prompts: [
      'Summarize the current workspace status and next actions',
      'Help me structure an execution plan for this project',
      'Review recent activity and suggest top priorities',
    ],
    computerPrompts: [
      'open notepad',
      'افتح كرسر وريل واي وشات جي بي تي',
      'افتح شات جي بي تي',
    ],
    sampleThreadTitle: 'Devuse Workspace',
  }
}
