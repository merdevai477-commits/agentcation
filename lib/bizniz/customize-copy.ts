import type { Lang } from '@/lib/copy'
import type { CustomizeKind } from './customize-types'

type Dict = Record<string, string>

const en = {
  navCustomize: 'Customize',
  title: 'Customize',
  subtitle:
    'Enterprise agent refinement — gaps, off-topic chats, moderation, and knowledge or pricing updates.',
  eyebrow: 'Agent operations',
  demoHint:
    'Train your own agent here. Devi Clerk pulls the facts out of what you write and saves them to your Business Story, so live replies use them.',
  queueTitle: 'Refinement queue',
  queueMeta: 'Review and teach your Business Agent',
  tabAll: 'All workstreams',
  tabUnanswered: 'Unanswered',
  tabOutOfContext: 'Out of context',
  tabProfanity: 'Moderation',
  tabKnowledge: 'Knowledge',
  tabPricing: 'Pricing & data',
  statusOpen: 'Open',
  statusReview: 'In review',
  statusResolved: 'Resolved',
  actionTeach: 'Apply to agent',
  actionResolve: 'Resolve',
  actionReview: 'Send to review',
  empty: 'No items in this workstream.',
  kindUnanswered: 'Unanswered',
  kindOutOfContext: 'Out of context',
  kindProfanity: 'Moderation',
  kindKnowledge: 'Knowledge',
  kindPricing: 'Pricing & data',
  statsOpen: 'Open items',
  statsFlagged: 'Moderation',
  statsKnowledge: 'Knowledge drafts',
  suggested: 'Recommended action',
  channel: 'Channel',
  client: 'Contact',
  langToggle: 'العربية',
  deviName: 'Devi Clerk',
  deviRole: 'Model trainer for your WhatsApp agent',
  deviOpen: 'Open trainer',
  deviClose: 'Close',
  deviPlaceholder: 'Paste a full agent prompt, or short notes: name, services, tone, FAQs…',
  deviSend: 'Send',
  deviWelcome:
    'Hi — I’m Devi. I know who you are. Write Arabic or English (or dialect); I’ll reply the same way and train your WhatsApp agent.',
  deviAck:
    'Saved into your Business Story. Keep chatting to refine tone and answers.',
  backSite: '← Back to site',
  wsUnansweredDesc: 'Questions the agent could not answer',
  wsContextDesc: 'Conversations outside business scope',
  wsModDesc: 'Flagged or inappropriate language',
  wsTrainDesc: 'New facts, prices, and training inputs',

  bankTitle: 'Answer bank',
  bankSub:
    'Customers ask the same thing many ways. The agent groups the wordings; you approve one answer and it reuses it.',
  bankEmpty: 'Nothing yet. Questions appear here once customers start asking.',
  bankAsked: 'asked',
  bankTimes: 'times',
  bankVariants: 'Wordings customers used',
  bankApprove: 'Approve',
  bankApproved: 'Approved',
  bankPending: 'Needs review',
  bankRejected: 'Rejected',
  bankReject: 'Reject',
  bankDelete: 'Delete',
  bankSave: 'Save answer',
  bankAdd: 'Add a question',
  bankAddQuestion: 'A question a customer would ask',
  bankAddAnswer: 'The answer the agent should give',
  bankCancel: 'Cancel',
  bankIntentPrice: 'Price',
  bankIntentHours: 'Working hours',
  bankIntentLocation: 'Location',
  bankIntentDelivery: 'Delivery',
  bankIntentPayment: 'Payment',
  bankIntentContact: 'Contact',
  bankIntentAvailability: 'Availability',
  bankIntentCustom: 'Other',
} satisfies Dict

const ar: Dict = {
  navCustomize: 'تخصيص',
  title: 'تخصيص',
  subtitle:
    'تحسين وكيل الأعمال على مستوى المؤسسة — فجوات الرد، خارج السياق، الإشراف، وتحديث المعرفة أو الأسعار.',
  eyebrow: 'تشغيل الوكيل',
  demoHint:
    'درّب الأيجينت بتاعك من هنا. ديفي بياخد المعلومات من كلامك ويحفظها في قصة البيزنز، والردود الحية بتستخدمها.',
  queueTitle: 'طابور التحسين',
  queueMeta: 'راجع ودرّب وكيل الأعمال',
  tabAll: 'كل المسارات',
  tabUnanswered: 'بدون إجابة',
  tabOutOfContext: 'خارج السياق',
  tabProfanity: 'إشراف',
  tabKnowledge: 'المعرفة',
  tabPricing: 'الأسعار والبيانات',
  statusOpen: 'مفتوح',
  statusReview: 'قيد المراجعة',
  statusResolved: 'مكتمل',
  actionTeach: 'تطبيق على الوكيل',
  actionResolve: 'إكمال',
  actionReview: 'إحالة للمراجعة',
  empty: 'لا توجد عناصر في هذا المسار حالياً.',
  kindUnanswered: 'بدون إجابة',
  kindOutOfContext: 'خارج السياق',
  kindProfanity: 'إشراف',
  kindKnowledge: 'معرفة',
  kindPricing: 'أسعار وبيانات',
  statsOpen: 'عناصر مفتوحة',
  statsFlagged: 'إشراف',
  statsKnowledge: 'مسودات معرفة',
  suggested: 'الإجراء المقترح',
  channel: 'القناة',
  client: 'جهة الاتصال',
  langToggle: 'English',
  deviName: 'ديفي الموظف',
  deviRole: 'مدرب الموديل لوكيل واتساب',
  deviOpen: 'فتح المدرب',
  deviClose: 'إغلاق',
  deviPlaceholder: 'الصق برومبت الوكيل كامل، أو ملاحظات قصيرة: الاسم، الخدمات، النبرة، FAQ…',
  deviSend: 'إرسال',
  deviWelcome:
    'أهلاً — أنا ديفي. عارف مين صاحب الحساب. اكتب عربي أو إنجليزي أو عامية؛ هرد بنفس لغتك وأدرّب وكيل واتساب على طريقتك.',
  deviAck:
    'اتحفظ في قصة البيزنز. كمّل الشات عشان نظبط الأسلوب أكتر.',
  backSite: '← الرجوع للموقع',
  wsUnansweredDesc: 'أسئلة لم يتمكن الوكيل من الإجابة عليها',
  wsContextDesc: 'محادثات خارج نطاق العمل',
  wsModDesc: 'لغة مُعلَّمة أو غير لائقة',
  wsTrainDesc: 'حقائق وأسعار ومدخلات تدريب جديدة',

  bankTitle: 'بنك الإجابات',
  bankSub:
    'العملاء بيسألوا نفس السؤال بصيغ كتير. الأيجينت بيجمّع الصيغ مع بعض، وانت بتعتمد إجابة واحدة فيستخدمها كل مرة.',
  bankEmpty: 'لسه فاضي. الأسئلة هتظهر هنا أول ما العملاء يبدأوا يسألوا.',
  bankAsked: 'اتسأل',
  bankTimes: 'مرة',
  bankVariants: 'الصيغ اللي العملاء كتبوها',
  bankApprove: 'اعتماد',
  bankApproved: 'معتمدة',
  bankPending: 'محتاجة مراجعة',
  bankRejected: 'مرفوضة',
  bankReject: 'رفض',
  bankDelete: 'حذف',
  bankSave: 'حفظ الإجابة',
  bankAdd: 'إضافة سؤال',
  bankAddQuestion: 'سؤال زي ما العميل هيكتبه',
  bankAddAnswer: 'الإجابة اللي الأيجينت يقولها',
  bankCancel: 'إلغاء',
  bankIntentPrice: 'السعر',
  bankIntentHours: 'المواعيد',
  bankIntentLocation: 'المكان',
  bankIntentDelivery: 'التوصيل',
  bankIntentPayment: 'الدفع',
  bankIntentContact: 'التواصل',
  bankIntentAvailability: 'التوفر',
  bankIntentCustom: 'أخرى',
}

export function customizeCopy(lang: Lang) {
  return lang === 'ar' ? ar : en
}

export function kindLabel(lang: Lang, kind: CustomizeKind) {
  const t = customizeCopy(lang)
  switch (kind) {
    case 'unanswered':
      return t.kindUnanswered
    case 'out_of_context':
      return t.kindOutOfContext
    case 'profanity':
      return t.kindProfanity
    case 'knowledge':
      return t.kindKnowledge
    case 'pricing':
      return t.kindPricing
  }
}

export const BIZNIZ_NAV = {
  en: {
    brandTitle: 'Dev Business',
    brandSub: 'Business Agents',
    home: 'Home',
    clients: 'Clients',
    customize: 'Customize',
    automations: 'AI Automations',
    messages: 'Messages',
    devuse: 'Devuse',
    authenticate: 'Channels',
    settings: 'Settings',
    owner: 'Owner',
    backSite: '← Back to site',
  },
  ar: {
    brandTitle: 'Dev Business',
    brandSub: 'وكلاء الأعمال',
    home: 'الرئيسية',
    clients: 'العملاء',
    customize: 'تخصيص',
    automations: 'أتمتة الذكاء',
    messages: 'الرسائل',
    devuse: 'Devuse',
    authenticate: 'القنوات',
    settings: 'الإعدادات',
    owner: 'المالك',
    backSite: '← الرجوع للموقع',
  },
} as const
