import type { Lang } from '@/lib/copy'
import type { ConnectionStatus } from './types'

const en = {
  langToggle: 'العربية',
  eyebrow: 'Dev Business · Live workspace',
  newAutomation: 'New Automation',
  demoBar: 'WhatsApp, Instagram and Messenger reply when linked. Telegram is coming soon.',
  more: 'More',
  comingSoon: 'Coming soon',
  connect: 'Connect',
  loading: 'Loading…',
  open: 'Open',
  viewAll: 'View all',
  live: 'live',
  demo: 'demo',

  status: {
    active: 'Active',
    paused: 'Paused',
    disconnected: 'Disconnected',
    error: 'Error',
    available: 'Not connected',
  } satisfies Record<ConnectionStatus, string>,

  aiState: {
    on: 'AI replying',
    chat_paused: 'AI off for this chat',
    human: 'You took over',
  },

  // Home
  welcome: (name: string) => `Welcome back, ${name}`,
  homeSub: 'Manage your clients and automate their business in one place.',
  setupTitle: 'Get your agent live',
  setupLink: 'Link your WhatsApp number',
  setupStory: 'Teach the agent your business (Business Story or Devi)',
  setupFirst: 'Receive your first customer message',
  setupDone: 'Done',
  setupGo: 'Start',
  agentPausedBanner: 'AI auto-reply is paused — customers get no automatic answers.',
  resumeNow: 'Resume now',
  autoTitle: 'AI Automations',
  autoMeta: 'Live WhatsApp volume this month',
  thisMonth: 'This month',
  last14: 'Last 14 days',
  connectWaEmpty: 'Connect WhatsApp from Authenticate to see live volume.',
  goAuthenticate: 'Go to Authenticate',
  messagesWord: 'messages',
  connectedApps: 'Connected Apps',
  details: 'Details',
  viewMessages: 'View messages',
  totalMessages: 'Total Messages',
  totalMeta: 'Daily WhatsApp messages (customers, AI and you)',
  chartLabel: 'Message volume chart',
  metricsTitle: 'Agent performance',
  metricsMeta: 'This month',
  avgResponse: 'Avg. response time',
  aiReplies: 'AI replies',
  ownerReplies: 'Your replies',
  fallbackReplies: 'Failed AI replies',
  fallbackHint: 'Customer got the generic "we will reply soon" message.',
  quietChats: 'Chats handled by you',
  messagesCard: 'Messages',
  noWaMessages: 'No WhatsApp messages yet.',
  recentLogs: 'Recent Logs',
  logsEmpty: 'Logs appear here when customers message your linked WhatsApp.',
  clients: 'Clients',
  waContacts: 'WhatsApp contacts',
  fromSession: 'From your linked session',

  // Automations
  autoPageSub: 'Turn the WhatsApp AI agent on or off for every chat.',
  colAutomation: 'Automation',
  colPlatform: 'Platform',
  colStatus: 'Status',
  colMessages: 'Messages',
  colLastActivity: 'Last activity',
  waAgent: 'WhatsApp Support Agent',
  linking: 'Linking…',
  pause: 'Pause',
  resume: 'Resume',
  linkWhatsApp: 'Link WhatsApp',
  linkFirst: 'Link WhatsApp from Authenticate before resuming the agent.',
  newAutoNotice: 'Connect WhatsApp from Authenticate, then manage the live agent here.',
  otherSoon: 'Instagram, Telegram and Messenger automations are coming soon.',
  pausedExplainer:
    'While paused, WhatsApp stays linked and every message is still saved — the AI just stops answering. You can also pause the AI for a single chat from Messages.',
  dismiss: 'Dismiss',

  // Messages
  messagesTitle: 'Messages',
  messagesSub: 'Your real WhatsApp conversations — reply yourself or let the AI handle it.',
  searchMessages: 'Search by name or message…',
  noChats: 'No conversations yet.',
  pickChat: 'Pick a conversation',
  back: 'Back',
  you: 'You',
  aiAgent: 'AI Agent',
  fallbackTag: 'fallback',
  composerPlaceholder: 'Write a reply — it is sent from your WhatsApp number',
  send: 'Send',
  sending: 'Sending…',
  pauseAiChat: 'Pause AI here',
  resumeAiChat: 'Let AI reply',
  humanNote: (time: string) => `You replied, so the AI waits until ${time}. Press "Let AI reply" to hand it back now.`,
  chatPausedNote: 'AI is off for this chat. Only you reply here.',
  agentPausedNote: 'AI auto-reply is paused for all chats (AI Automations).',
  aiOnNote: 'AI replies automatically. If you reply yourself, the AI steps aside for 30 minutes.',

  // Clients
  clientsSub: 'Everyone who messaged your linked WhatsApp.',
  searchClients: 'Search name, number or message…',
  colClient: 'Client',
  colPhone: 'Number',
  colLastMessage: 'Last message',
  colWhen: 'When',
  colAi: 'AI',
  noClients: 'No clients yet — they appear after the first WhatsApp message.',
  noClientsMatch: 'No clients match this search.',

  // Authenticate
  authTitle: 'Authenticate',
  authSub: 'Link WhatsApp for live AI replies and teach the agent your business.',
  authBanner:
    'WhatsApp links through a QR session (like WhatsApp Web) and replies using your Business Story.',
  soonCard: 'Telegram is next. Instagram and Messenger connect from the card above.',

  // Settings
  settingsTitle: 'Settings',
  settingsSub: 'Profile and workspace preferences.',
  profile: 'Profile',
  name: 'Name',
  email: 'Email',
  company: 'Company',
  phone: 'Phone',
  notProvided: 'Not provided',
  service: 'Service',
  language: 'Language',
  languageHint: 'Dashboard language. The AI always answers customers in their own language.',
  whatsappSettings: 'WhatsApp agent',
  manageConnection: 'Manage connection',
  linkedNumber: 'Linked number',
  notLinked: 'Not linked',
  autoReply: 'AI auto-reply',
  appearance: 'Appearance',
  dark: 'Dark',
  light: 'Light',
}

type Copy = typeof en

const ar: Copy = {
  langToggle: 'English',
  eyebrow: 'Dev Business · مساحة عمل حية',
  newAutomation: 'أتمتة جديدة',
  demoBar: 'واتساب وإنستجرام وماسنجر بيردوا بعد الربط. تليجرام لسه قريباً.',
  more: 'المزيد',
  comingSoon: 'قريباً',
  connect: 'اربط',
  loading: 'جاري التحميل…',
  open: 'فتح',
  viewAll: 'عرض الكل',
  live: 'حي',
  demo: 'تجريبي',

  status: {
    active: 'شغال',
    paused: 'متوقف',
    disconnected: 'غير متصل',
    error: 'خطأ',
    available: 'غير مربوط',
  },

  aiState: {
    on: 'الذكاء بيرد',
    chat_paused: 'الذكاء مقفول للمحادثة دي',
    human: 'إنت اللي بترد',
  },

  welcome: (name: string) => `أهلاً بيك تاني يا ${name}`,
  homeSub: 'تابع عملاءك وخلّي الوكيل يشتغل على البيزنس بتاعك من مكان واحد.',
  setupTitle: 'شغّل الوكيل بتاعك',
  setupLink: 'اربط رقم الواتساب',
  setupStory: 'عرّف الوكيل على البيزنس (قصة البيزنس أو ديفي)',
  setupFirst: 'استقبل أول رسالة من عميل',
  setupDone: 'تم',
  setupGo: 'ابدأ',
  agentPausedBanner: 'الرد التلقائي متوقف — العملاء مش هيوصلهم رد أوتوماتيك.',
  resumeNow: 'شغّله تاني',
  autoTitle: 'أتمتة الذكاء',
  autoMeta: 'حجم رسائل واتساب الحي الشهر ده',
  thisMonth: 'الشهر ده',
  last14: 'آخر 14 يوم',
  connectWaEmpty: 'اربط واتساب من صفحة الربط عشان تشوف الأرقام الحية.',
  goAuthenticate: 'روح لصفحة الربط',
  messagesWord: 'رسالة',
  connectedApps: 'التطبيقات المربوطة',
  details: 'التفاصيل',
  viewMessages: 'عرض الرسائل',
  totalMessages: 'إجمالي الرسائل',
  totalMeta: 'رسائل واتساب يومياً (العملاء والذكاء وإنت)',
  chartLabel: 'رسم بياني لحجم الرسائل',
  metricsTitle: 'أداء الوكيل',
  metricsMeta: 'الشهر ده',
  avgResponse: 'متوسط وقت الرد',
  aiReplies: 'ردود الذكاء',
  ownerReplies: 'ردودك إنت',
  fallbackReplies: 'ردود فشلت',
  fallbackHint: 'العميل وصله الرد العام "رسالتك وصلتنا".',
  quietChats: 'محادثات بترد فيها بنفسك',
  messagesCard: 'الرسائل',
  noWaMessages: 'لسه مفيش رسائل واتساب.',
  recentLogs: 'آخر السجلات',
  logsEmpty: 'السجلات هتظهر هنا لما العملاء يبعتوا على الواتساب المربوط.',
  clients: 'العملاء',
  waContacts: 'جهة اتصال على واتساب',
  fromSession: 'من الجلسة المربوطة',

  autoPageSub: 'شغّل أو وقّف وكيل واتساب الذكي لكل المحادثات.',
  colAutomation: 'الأتمتة',
  colPlatform: 'المنصة',
  colStatus: 'الحالة',
  colMessages: 'الرسائل',
  colLastActivity: 'آخر نشاط',
  waAgent: 'وكيل دعم واتساب',
  linking: 'جاري الربط…',
  pause: 'إيقاف',
  resume: 'تشغيل',
  linkWhatsApp: 'اربط واتساب',
  linkFirst: 'اربط واتساب من صفحة الربط الأول قبل ما تشغّل الوكيل.',
  newAutoNotice: 'اربط واتساب من صفحة الربط، وبعدين تحكّم في الوكيل من هنا.',
  otherSoon: 'أتمتة إنستجرام وتليجرام وماسنجر قريباً.',
  pausedExplainer:
    'وقت الإيقاف الواتساب بيفضل مربوط وكل الرسائل بتتسجل — الذكاء بس بيبطّل يرد. وتقدر توقف الذكاء لمحادثة واحدة من صفحة الرسائل.',
  dismiss: 'إخفاء',

  messagesTitle: 'الرسائل',
  messagesSub: 'محادثات الواتساب الحقيقية — رد بنفسك أو سيب الذكاء يرد.',
  searchMessages: 'ابحث بالاسم أو الرسالة…',
  noChats: 'لسه مفيش محادثات.',
  pickChat: 'اختار محادثة',
  back: 'رجوع',
  you: 'إنت',
  aiAgent: 'الوكيل الذكي',
  fallbackTag: 'رد احتياطي',
  composerPlaceholder: 'اكتب رد — هيتبعت من رقم الواتساب بتاعك',
  send: 'إرسال',
  sending: 'جاري الإرسال…',
  pauseAiChat: 'وقّف الذكاء هنا',
  resumeAiChat: 'خلّي الذكاء يرد',
  humanNote: (time: string) => `إنت رديت، فالذكاء هيستنى لحد ${time}. دوس "خلّي الذكاء يرد" لو عايز ترجّعه دلوقتي.`,
  chatPausedNote: 'الذكاء مقفول للمحادثة دي. إنت بس اللي بترد هنا.',
  agentPausedNote: 'الرد التلقائي متوقف لكل المحادثات (من صفحة أتمتة الذكاء).',
  aiOnNote: 'الذكاء بيرد أوتوماتيك. لو رديت بنفسك، الذكاء بيسيبلك المحادثة 30 دقيقة.',

  clientsSub: 'كل اللي بعتولك على الواتساب المربوط.',
  searchClients: 'ابحث بالاسم أو الرقم أو الرسالة…',
  colClient: 'العميل',
  colPhone: 'الرقم',
  colLastMessage: 'آخر رسالة',
  colWhen: 'إمتى',
  colAi: 'الذكاء',
  noClients: 'لسه مفيش عملاء — هيظهروا بعد أول رسالة واتساب.',
  noClientsMatch: 'مفيش عملاء مطابقين للبحث.',

  authTitle: 'الربط',
  authSub: 'اربط واتساب عشان الردود الذكية الحية، وعرّف الوكيل على البيزنس بتاعك.',
  authBanner: 'واتساب بيتربط عن طريق QR (زي واتساب ويب) وبيرد حسب قصة البيزنس بتاعك.',
  soonCard: 'تيليجرام لسه قريباً. إنستجرام وماسنجر بيتربطوا من الكرت اللي فوق.',

  settingsTitle: 'الإعدادات',
  settingsSub: 'بيانات الحساب وتفضيلات مساحة العمل.',
  profile: 'الملف الشخصي',
  name: 'الاسم',
  email: 'الإيميل',
  company: 'الشركة',
  phone: 'الموبايل',
  notProvided: 'مش موجود',
  service: 'الخدمة',
  language: 'اللغة',
  languageHint: 'لغة الداشبورد. الذكاء دايماً بيرد على العميل بلغته.',
  whatsappSettings: 'وكيل واتساب',
  manageConnection: 'إدارة الربط',
  linkedNumber: 'الرقم المربوط',
  notLinked: 'مش مربوط',
  autoReply: 'الرد التلقائي',
  appearance: 'المظهر',
  dark: 'داكن',
  light: 'فاتح',
}

export function dashboardCopy(lang: Lang): Copy {
  return lang === 'ar' ? ar : en
}

export function relativeTimeIn(lang: Lang, iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.round(diff / 60000)
  if (mins < 1) return lang === 'ar' ? 'دلوقتي' : 'just now'
  if (mins < 60) return lang === 'ar' ? `من ${mins} د` : `${mins}m ago`
  const hours = Math.round(mins / 60)
  if (hours < 48) return lang === 'ar' ? `من ${hours} س` : `${hours}h ago`
  const days = Math.round(hours / 24)
  return lang === 'ar' ? `من ${days} يوم` : `${days}d ago`
}

export function formatDuration(lang: Lang, seconds: number | null): string {
  if (seconds === null) return '—'
  if (seconds < 60) return lang === 'ar' ? `${seconds} ث` : `${seconds}s`
  const mins = Math.round(seconds / 60)
  if (mins < 60) return lang === 'ar' ? `${mins} د` : `${mins}m`
  const hours = Math.round(mins / 60)
  return lang === 'ar' ? `${hours} س` : `${hours}h`
}
