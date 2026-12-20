import type { Lang } from '@/lib/copy'

export type DevuseVariant = 'dave' | 'bizniz'

export type DevuseModeId = 'assistant' | 'planner' | 'debugger'

export interface DevuseMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  isPlaceholder?: boolean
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
}

export function devuseCopy(lang: Lang) {
  if (lang === 'ar') {
    return {
      title: 'Devuse',
      subtitle: 'مساحة محادثة الوكيل الذكي — جاهزة للربط',
      uiReadyBadge: 'واجهة جاهزة',
      noBackendNotice: 'معاينة المكونات فقط — لا يوجد رد حقيقي من الخادم حالياً.',
      newChat: 'محادثة جديدة',
      historyTitle: 'المحادثات',
      emptyHistory: 'ابدأ محادثة جديدة من الأسفل.',
      clearChat: 'مسح المحادثة',
      toggleThreads: 'المحادثات',
      welcomeTitle: 'أهلاً بك في Devuse',
      welcomeBody:
        'اكتب ما تريد للوكيل أو اختر أحد الاقتراحات الجاهزة. تم تجهيز جميع مكونات الشات وهي جاهزة للربط بالباك إند لاحقاً.',
      placeholder: 'اكتب رسالتك لـ Devuse… (Enter للإرسال، Shift+Enter لسطر جديد)',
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
      sampleThreadTitle: 'مساحة عمل Devuse',
    }
  }

  return {
    title: 'Devuse',
    subtitle: 'AI agent chat workspace — components ready for backend wiring',
    uiReadyBadge: 'UI Preview',
    noBackendNotice: 'Component preview only — live agent replies are not connected yet.',
    newChat: 'New chat',
    historyTitle: 'Conversations',
    emptyHistory: 'Start a new conversation below.',
    clearChat: 'Clear chat',
    toggleThreads: 'Threads',
    welcomeTitle: 'Welcome to Devuse',
    welcomeBody:
      'Send a prompt or pick a starter below. All chat agent components are staged and ready to be wired to a live backend.',
    placeholder: 'Message Devuse… (Enter to send, Shift+Enter for new line)',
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
    sampleThreadTitle: 'Devuse Workspace',
  }
}
