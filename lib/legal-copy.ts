import type { Lang } from '@/lib/copy'

export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'privacy@your-domain.com'
export const LEGAL_UPDATED = { en: 'December 2, 2026', ar: '2 ديسمبر 2026' } satisfies Record<Lang, string>

export type LegalSection = {
  id: string
  title: string
  paragraphs?: string[]
  bullets?: string[]
  /** Shown after the bullets */
  notes?: string[]
}

export type LegalDoc = {
  title: string
  intro: string
  sections: LegalSection[]
}

const privacyEn: LegalDoc = {
  title: 'Privacy Policy',
  intro:
    'This policy explains what information Agentication ("we", "us") collects when you use our website, dashboard and AI business agents, how we use it, and the choices you have.',
  sections: [
    {
      id: 'collect',
      title: '1. Information we collect',
      bullets: [
        'Account information: your name, email address and profile picture from sign-in (handled by our authentication provider, Clerk).',
        'Business profile: company name, phone number and the answers you give during onboarding.',
        'Business Story and training content: services, prices, FAQs, tone and any prompts you give the agent or Devi, our trainer assistant.',
        'Connected channel data: when you link WhatsApp, Facebook Messenger or Instagram, we store the connection details needed to send and receive messages on your behalf (for example the linked phone number, Page ID or Instagram account ID, and encrypted access tokens or session keys).',
        'Customer conversations: messages your customers send to your connected channels, the replies sent by the AI agent or by you, and basic contact details provided by the platform (such as display name, phone number or platform user ID).',
        'Technical data: logs, IP address, browser type and usage events needed to operate, secure and improve the service.',
      ],
    },
    {
      id: 'use',
      title: '2. How we use information',
      bullets: [
        'To provide the service: show your conversations in the dashboard and generate and send automatic replies to your customers.',
        'To train your agent on your own business information so its answers match your business.',
        'To operate, secure, debug and improve the platform, and to prevent abuse.',
        'To contact you about your account, security and important service changes.',
      ],
      notes: [
        'We do not sell personal information, and we do not use your customers’ messages for advertising.',
      ],
    },
    {
      id: 'meta',
      title: '3. Data from Meta platforms (Facebook Messenger and Instagram)',
      paragraphs: [
        'If you connect a Facebook Page or an Instagram professional account, we receive only the data covered by the permissions you approve: basic account and Page information and the messages sent to that Page or account. We use this data solely to show your conversations and to reply to your customers on your behalf.',
        'We do not transfer Meta platform data to data brokers or advertising networks, and we handle it in line with the Meta Platform Terms. You can disconnect at any time from your dashboard or from your Facebook / Instagram settings (Apps and Websites).',
      ],
    },
    {
      id: 'share',
      title: '4. Who we share information with',
      paragraphs: [
        'We share information only with service providers that help us run Agentication, and only as needed to provide the service:',
      ],
      bullets: [
        'Clerk: sign-in and account management.',
        'Railway and our managed PostgreSQL provider: hosting and database storage.',
        'OpenRouter and the AI model providers it routes to: messages and your Business Story are sent to generate replies. They are not used to build advertising profiles.',
        'Meta (WhatsApp, Messenger, Instagram): to deliver messages through the channels you connect.',
        'Authorities, when the law requires it or to protect the rights and safety of users and the public.',
      ],
    },
    {
      id: 'retention',
      title: '5. How long we keep data',
      paragraphs: [
        'We keep your account and conversation data while your account is active. When you disconnect a channel, its access tokens and session keys are deleted. When you delete your account or ask us to delete your data, we delete it within 30 days, except for information we must keep by law or to resolve disputes. Backups are overwritten on a rolling schedule.',
      ],
    },
    {
      id: 'security',
      title: '6. Security',
      paragraphs: [
        'We use encrypted connections (HTTPS), access controls, and encrypted storage for access tokens. No system is perfectly secure, but we work to protect your information and fix issues quickly.',
      ],
    },
    {
      id: 'rights',
      title: '7. Your rights and choices',
      bullets: [
        'Access or export the data in your account.',
        'Correct your profile and Business Story at any time from the dashboard.',
        'Pause the AI agent, disconnect a channel or delete your data. See our Data Deletion page.',
        'Object to or restrict certain processing, where the law gives you that right.',
      ],
    },
    {
      id: 'customers',
      title: '8. If you are a customer of a business using Agentication',
      paragraphs: [
        'The business you message controls your conversation data and decides how it is used. We process it on their behalf. To access or delete your messages, contact that business. You can also contact us and we will forward your request.',
      ],
    },
    {
      id: 'children',
      title: '9. Children',
      paragraphs: ['Agentication is not intended for anyone under 18, and we do not knowingly collect data from children.'],
    },
    {
      id: 'changes',
      title: '10. Changes to this policy',
      paragraphs: [
        'We may update this policy. We will change the "Last updated" date and, for important changes, notify you in the dashboard or by email.',
      ],
    },
    {
      id: 'contact',
      title: '11. Contact us',
      paragraphs: [`For privacy questions or requests, email ${CONTACT_EMAIL}.`],
    },
  ],
}

const privacyAr: LegalDoc = {
  title: 'سياسة الخصوصية',
  intro:
    'السياسة دي بتوضح المعلومات اللي Agentication ("إحنا") بتجمعها لما تستخدم الموقع والداشبورد ووكلاء الأعمال الذكية، وبنستخدمها إزاي، والاختيارات المتاحة ليك.',
  sections: [
    {
      id: 'collect',
      title: '1. المعلومات اللي بنجمعها',
      bullets: [
        'بيانات الحساب: الاسم والإيميل وصورة البروفايل من تسجيل الدخول (من خلال مزوّد تسجيل الدخول Clerk).',
        'بيانات البيزنس: اسم الشركة ورقم الموبايل والإجابات اللي بتديها وقت التسجيل.',
        'قصة البيزنس ومحتوى التدريب: الخدمات والأسعار والأسئلة الشائعة وأسلوب الرد وأي تعليمات بتديها للوكيل أو لمساعد التدريب "ديفي".',
        'بيانات القنوات المربوطة: لما تربط واتساب أو فيسبوك ماسنجر أو إنستجرام، بنحفظ بيانات الربط اللازمة عشان نستقبل ونبعت الرسائل بالنيابة عنك (زي رقم الموبايل المربوط، أو معرّف الصفحة أو حساب إنستجرام، ومفاتيح الوصول أو الجلسة بشكل مشفّر).',
        'محادثات العملاء: الرسائل اللي عملاءك بيبعتوها على القنوات المربوطة، والردود اللي بيبعتها الوكيل الذكي أو إنت، وبيانات التواصل الأساسية اللي المنصة بتوفرها (زي الاسم الظاهر أو رقم الموبايل أو معرّف المستخدم).',
        'بيانات تقنية: سجلات التشغيل وعنوان IP ونوع المتصفح وأحداث الاستخدام اللازمة لتشغيل الخدمة وحمايتها وتحسينها.',
      ],
    },
    {
      id: 'use',
      title: '2. بنستخدم المعلومات في إيه',
      bullets: [
        'تقديم الخدمة: عرض محادثاتك في الداشبورد، وإنشاء وإرسال ردود أوتوماتيك لعملاءك.',
        'تدريب الوكيل بتاعك على بيانات البيزنس بتاعك عشان ردوده تبقى مناسبة ليك.',
        'تشغيل المنصة وتأمينها وإصلاح الأعطال وتحسينها ومنع إساءة الاستخدام.',
        'التواصل معاك بخصوص حسابك والأمان والتغييرات المهمة في الخدمة.',
      ],
      notes: ['إحنا مش بنبيع البيانات الشخصية، ومش بنستخدم رسائل عملاءك في الإعلانات.'],
    },
    {
      id: 'meta',
      title: '3. البيانات من منصات Meta (فيسبوك ماسنجر وإنستجرام)',
      paragraphs: [
        'لو ربطت صفحة فيسبوك أو حساب إنستجرام احترافي، بنستقبل بس البيانات اللي الصلاحيات اللي وافقت عليها بتسمح بيها: بيانات الحساب والصفحة الأساسية والرسائل اللي بتوصل للصفحة أو الحساب. بنستخدم البيانات دي بس عشان نعرض محادثاتك ونرد على عملاءك بالنيابة عنك.',
        'مش بننقل بيانات منصات Meta لسماسرة البيانات أو شبكات الإعلانات، وبنتعامل معاها حسب شروط منصة Meta. تقدر تلغي الربط في أي وقت من الداشبورد أو من إعدادات فيسبوك / إنستجرام (التطبيقات والمواقع).',
      ],
    },
    {
      id: 'share',
      title: '4. بنشارك المعلومات مع مين',
      paragraphs: ['بنشارك المعلومات بس مع مزوّدي الخدمات اللي بيساعدونا نشغّل Agentication، وبالقدر اللازم لتقديم الخدمة:'],
      bullets: [
        'Clerk: تسجيل الدخول وإدارة الحسابات.',
        'Railway ومزوّد قاعدة بيانات PostgreSQL: الاستضافة وتخزين البيانات.',
        'OpenRouter ومزوّدي نماذج الذكاء الاصطناعي اللي بيوصّل ليهم: الرسائل وقصة البيزنس بتتبعت ليهم عشان يتولّد الرد، ومش بتُستخدم لعمل ملفات إعلانية.',
        'Meta (واتساب وماسنجر وإنستجرام): لتوصيل الرسائل على القنوات اللي بتربطها.',
        'الجهات الرسمية، لما القانون يطلب ده أو لحماية حقوق وسلامة المستخدمين والناس.',
      ],
    },
    {
      id: 'retention',
      title: '5. بنحتفظ بالبيانات قد إيه',
      paragraphs: [
        'بنحتفظ ببيانات حسابك ومحادثاتك طول ما حسابك شغال. لما تلغي ربط قناة، مفاتيح الوصول والجلسة بتاعتها بتتمسح. لما تمسح حسابك أو تطلب مسح بياناتك، بنمسحها خلال 30 يوم، ما عدا المعلومات اللي القانون بيلزمنا نحتفظ بيها أو اللازمة لحل نزاع. النسخ الاحتياطية بيتكتب فوقها بشكل دوري.',
      ],
    },
    {
      id: 'security',
      title: '6. الأمان',
      paragraphs: [
        'بنستخدم اتصالات مشفّرة (HTTPS) وصلاحيات وصول محدودة وتخزين مشفّر لمفاتيح الوصول. مفيش نظام آمن 100%، لكن بنشتغل على حماية بياناتك وبنصلّح أي مشكلة بسرعة.',
      ],
    },
    {
      id: 'rights',
      title: '7. حقوقك واختياراتك',
      bullets: [
        'تشوف أو تنزّل البيانات اللي في حسابك.',
        'تعدّل بياناتك وقصة البيزنس في أي وقت من الداشبورد.',
        'توقف الوكيل الذكي، أو تلغي ربط قناة، أو تمسح بياناتك. شوف صفحة حذف البيانات.',
        'تعترض على أنواع معينة من المعالجة أو تقيّدها، لو القانون بيديك الحق ده.',
      ],
    },
    {
      id: 'customers',
      title: '8. لو إنت عميل لبيزنس بيستخدم Agentication',
      paragraphs: [
        'البيزنس اللي بتراسله هو المسؤول عن بيانات محادثتك وبيحدد بتُستخدم إزاي، وإحنا بنعالجها بالنيابة عنه. عشان تشوف رسائلك أو تمسحها، تواصل مع البيزنس ده، أو تواصل معانا وإحنا هنوصّل طلبك.',
      ],
    },
    {
      id: 'children',
      title: '9. الأطفال',
      paragraphs: ['Agentication مش موجّهة لحد أقل من 18 سنة، ومش بنجمع بيانات أطفال عن قصد.'],
    },
    {
      id: 'changes',
      title: '10. التعديلات على السياسة',
      paragraphs: [
        'ممكن نحدّث السياسة دي. هنغيّر تاريخ "آخر تحديث"، ولو التعديل مهم هنبلّغك في الداشبورد أو بالإيميل.',
      ],
    },
    {
      id: 'contact',
      title: '11. تواصل معانا',
      paragraphs: [`لأي سؤال أو طلب متعلق بالخصوصية، ابعت على ${CONTACT_EMAIL}.`],
    },
  ],
}

const deletionEn: LegalDoc = {
  title: 'User Data Deletion',
  intro:
    'You can delete the data Agentication holds about you at any time. Choose the option that fits you. Every request is completed within 30 days.',
  sections: [
    {
      id: 'dashboard',
      title: '1. Delete from your dashboard (business owners)',
      bullets: [
        'Pause or remove the AI agent: Dashboard → AI Automations → Pause.',
        'Unlink WhatsApp and delete its session keys: Dashboard → Authenticate → WhatsApp → "Clear link".',
        'Disconnect Facebook Messenger or Instagram: Dashboard → Authenticate → choose the channel → Disconnect. Its access tokens are deleted immediately.',
        'Delete your whole account, including your profile, Business Story, connected channels and all stored conversations: send us a request by email (section 3).',
      ],
    },
    {
      id: 'meta',
      title: '2. Remove Agentication from Facebook or Instagram',
      bullets: [
        'Facebook: Settings & privacy → Settings → Apps and websites (Business integrations for Pages) → select Agentication → Remove.',
        'Instagram: Settings → Website permissions / Apps and websites → select Agentication → Remove.',
        'After you remove the app, Meta notifies us. We stop receiving your data and delete the related tokens and Page or account data within 30 days.',
      ],
    },
    {
      id: 'email',
      title: '3. Ask us by email',
      paragraphs: [
        `Email ${CONTACT_EMAIL} with the subject "Data deletion request". Include the email of your Agentication account, or your Facebook Page / Instagram username or WhatsApp number. Send it from the account email if you can, so we can verify you.`,
        'We confirm receipt within 3 business days, send you a confirmation code you can use to follow up, and email you again once the deletion is complete.',
      ],
    },
    {
      id: 'customers',
      title: '4. If you messaged a business that uses Agentication',
      paragraphs: [
        'Your messages belong to that business. Ask the business to delete your conversation. They can do it from their dashboard. You can also email us with the business name and your phone number or username, and we will make sure it is deleted.',
      ],
    },
    {
      id: 'what',
      title: '5. What gets deleted',
      bullets: [
        'Your account profile and onboarding details.',
        'Your Business Story, training notes and agent settings.',
        'Connected channel tokens, WhatsApp session keys and Page or account IDs.',
        'Stored conversations and messages.',
      ],
      notes: [
        'We may keep a minimal record that a deletion happened, plus anything the law requires us to keep (for example billing records). Backups are overwritten on a rolling schedule.',
      ],
    },
  ],
}

const deletionAr: LegalDoc = {
  title: 'حذف بيانات المستخدم',
  intro: 'تقدر تمسح البيانات اللي Agentication محتفظة بيها عنك في أي وقت. اختار الطريقة المناسبة ليك. أي طلب بيخلص خلال 30 يوم.',
  sections: [
    {
      id: 'dashboard',
      title: '1. المسح من الداشبورد (لأصحاب البيزنس)',
      bullets: [
        'وقف الوكيل الذكي: الداشبورد ← أتمتة الذكاء ← إيقاف.',
        'إلغاء ربط واتساب ومسح مفاتيح الجلسة: الداشبورد ← الربط ← واتساب ← "مسح الارتباط".',
        'إلغاء ربط فيسبوك ماسنجر أو إنستجرام: الداشبورد ← الربط ← اختار القناة ← إلغاء الربط. مفاتيح الوصول بتتمسح فوراً.',
        'مسح الحساب بالكامل، بما فيه بياناتك وقصة البيزنس والقنوات المربوطة وكل المحادثات المحفوظة: ابعتلنا طلب بالإيميل (البند 3).',
      ],
    },
    {
      id: 'meta',
      title: '2. إزالة Agentication من فيسبوك أو إنستجرام',
      bullets: [
        'فيسبوك: الإعدادات والخصوصية ← الإعدادات ← التطبيقات والمواقع (أو عمليات تكامل الأعمال للصفحات) ← اختار Agentication ← إزالة.',
        'إنستجرام: الإعدادات ← أذونات المواقع / التطبيقات والمواقع ← اختار Agentication ← إزالة.',
        'بعد ما تشيل التطبيق، Meta بتبلّغنا. بنبطّل نستقبل بياناتك، وبنمسح مفاتيح الوصول وبيانات الصفحة أو الحساب خلال 30 يوم.',
      ],
    },
    {
      id: 'email',
      title: '3. اطلب المسح بالإيميل',
      paragraphs: [
        `ابعت إيميل على ${CONTACT_EMAIL} بعنوان "طلب حذف بيانات". اكتب فيه إيميل حسابك على Agentication، أو اسم صفحة فيسبوك / حساب إنستجرام، أو رقم الواتساب. ولو تقدر ابعته من إيميل الحساب نفسه، عشان نتأكد إنه إنت.`,
        'هنأكد إننا استلمنا طلبك خلال 3 أيام عمل، وهنبعتلك كود تأكيد تتابع بيه الطلب، وهنبعتلك تاني لما المسح يخلص.',
      ],
    },
    {
      id: 'customers',
      title: '4. لو راسلت بيزنس بيستخدم Agentication',
      paragraphs: [
        'رسائلك تابعة للبيزنس ده. اطلب منه يمسح المحادثة، وهو يقدر يعمل ده من الداشبورد بتاعه. أو ابعتلنا إيميل فيه اسم البيزنس ورقمك أو اسم المستخدم، وإحنا هنتأكد إنها اتمسحت.',
      ],
    },
    {
      id: 'what',
      title: '5. إيه اللي بيتمسح',
      bullets: [
        'بيانات حسابك وبيانات التسجيل.',
        'قصة البيزنس وملاحظات التدريب وإعدادات الوكيل.',
        'مفاتيح وصول القنوات المربوطة ومفاتيح جلسة واتساب ومعرّفات الصفحات والحسابات.',
        'المحادثات والرسائل المحفوظة.',
      ],
      notes: [
        'ممكن نحتفظ بسجل بسيط إن المسح حصل، وبأي حاجة القانون بيلزمنا نحتفظ بيها (زي سجلات الفواتير). النسخ الاحتياطية بيتكتب فوقها بشكل دوري.',
      ],
    },
  ],
}

const termsEn: LegalDoc = {
  title: 'Terms of Service',
  intro:
    'These terms govern your use of the Agentication website, dashboard and AI agents (Dev Business and Dev Doctor). By creating an account or using the service you agree to them.',
  sections: [
    {
      id: 'service',
      title: '1. The service',
      paragraphs: [
        'Agentication provides AI agents that reply to your customers on connected messaging channels and help your engineering team investigate errors and propose code fixes. Features may change as we improve the product.',
      ],
    },
    {
      id: 'account',
      title: '2. Your account',
      bullets: [
        'You must provide accurate information and keep your sign-in credentials secure.',
        'You are responsible for activity under your account and for the team members you invite.',
        'You must be authorized to act for the business you register and for any channel, page, repository or project you connect.',
      ],
    },
    {
      id: 'use',
      title: '3. Acceptable use',
      bullets: [
        'Do not use the service to send spam, unlawful content or messages your customers have not agreed to receive.',
        'Follow the policies of each connected platform, including the WhatsApp, Meta, GitHub and Sentry terms.',
        'Do not attempt to break, overload, reverse engineer or bypass the security of the service.',
      ],
    },
    {
      id: 'ai',
      title: '4. AI output and approvals',
      paragraphs: [
        'AI agents can make mistakes. You are responsible for reviewing the information you give the agent and the replies and code changes it produces. Dev Doctor only opens pull requests after you approve a proposed fix, and you decide whether to merge or deploy it.',
      ],
    },
    {
      id: 'content',
      title: '5. Your content',
      paragraphs: [
        'You keep ownership of your business information, conversations and code. You give us permission to process that content only to provide and secure the service, as described in our Privacy Policy.',
      ],
    },
    {
      id: 'plans',
      title: '6. Plans and payment',
      paragraphs: [
        'Free and paid plans are described on our pricing page. Paid plans, limits and prices will be shown before you subscribe, and you can cancel at any time. Some integrations may require separate fees from third-party providers.',
      ],
    },
    {
      id: 'termination',
      title: '7. Suspension and termination',
      paragraphs: [
        'You can stop using the service and request deletion of your data at any time. We may suspend accounts that break these terms or put the service or other users at risk.',
      ],
    },
    {
      id: 'liability',
      title: '8. Disclaimers and liability',
      paragraphs: [
        'The service is provided "as is". To the extent permitted by law, we are not liable for indirect or consequential losses, lost profits or data, and our total liability is limited to the amount you paid us in the 12 months before the claim.',
      ],
    },
    {
      id: 'changes',
      title: '9. Changes to these terms',
      paragraphs: [`We may update these terms. If changes are significant we will notify you by email or in the dashboard. Questions? Email ${CONTACT_EMAIL}.`],
    },
  ],
}

const termsAr: LegalDoc = {
  title: 'شروط الاستخدام',
  intro:
    'الشروط دي بتنظّم استخدامك لموقع Agentication ولوحة التحكم ووكلاء الذكاء الاصطناعي (Dev Business وDev Doctor). لما تعمل حساب أو تستخدم الخدمة، يبقى إنت موافق عليها.',
  sections: [
    {
      id: 'service',
      title: '1. الخدمة',
      paragraphs: [
        'Agentication بتقدّم وكلاء ذكاء اصطناعي بيردوا على عملائك في قنوات المراسلة المربوطة، وبيساعدوا فريقك الهندسي يحقق في الأخطاء ويقترح إصلاحات للكود. المميزات ممكن تتغير وإحنا بنطوّر المنتج.',
      ],
    },
    {
      id: 'account',
      title: '2. حسابك',
      bullets: [
        'لازم تدخل بيانات صحيحة وتحافظ على بيانات الدخول بتاعتك.',
        'إنت مسؤول عن أي نشاط على حسابك وعن أعضاء الفريق اللي بتدعوهم.',
        'لازم تكون مخوّل تتصرف باسم البيزنس اللي بتسجله، وباسم أي قناة أو صفحة أو مستودع أو مشروع بتربطه.',
      ],
    },
    {
      id: 'use',
      title: '3. الاستخدام المسموح',
      bullets: [
        'ما تستخدمش الخدمة لإرسال سبام أو محتوى مخالف للقانون أو رسائل عملاؤك ما وافقوش يستقبلوها.',
        'التزم بسياسات كل منصة مربوطة، ومنها شروط واتساب وMeta وGitHub وSentry.',
        'ما تحاولش تعطّل الخدمة أو تضغط عليها أو تفك شفرتها أو تتخطى حمايتها.',
      ],
    },
    {
      id: 'ai',
      title: '4. ردود الذكاء الاصطناعي والموافقات',
      paragraphs: [
        'وكلاء الذكاء الاصطناعي ممكن يغلطوا. إنت مسؤول تراجع المعلومات اللي بتديها للوكيل والردود وتغييرات الكود اللي بيطلّعها. Dev Doctor مش بيفتح Pull Request غير بعد ما توافق على الإصلاح المقترح، وإنت اللي بتقرر تدمجه أو تنشره.',
      ],
    },
    {
      id: 'content',
      title: '5. المحتوى بتاعك',
      paragraphs: [
        'بيانات البيزنس والمحادثات والكود بتفضل ملكك. وإنت بتدينا إذن نعالج المحتوى ده بس عشان نقدّم الخدمة ونأمّنها، زي ما هو موضح في سياسة الخصوصية.',
      ],
    },
    {
      id: 'plans',
      title: '6. الخطط والدفع',
      paragraphs: [
        'الخطط المجانية والمدفوعة موضحة في صفحة الأسعار. أسعار وحدود الخطط المدفوعة هتظهرلك قبل ما تشترك، وتقدر تلغي في أي وقت. بعض التكاملات ممكن تحتاج رسوم منفصلة من مزوّدين خارجيين.',
      ],
    },
    {
      id: 'termination',
      title: '7. الإيقاف وإنهاء الحساب',
      paragraphs: [
        'تقدر توقف استخدام الخدمة وتطلب مسح بياناتك في أي وقت. وإحنا ممكن نوقف أي حساب بيخالف الشروط دي أو بيعرّض الخدمة أو المستخدمين التانيين للخطر.',
      ],
    },
    {
      id: 'liability',
      title: '8. إخلاء المسؤولية',
      paragraphs: [
        'الخدمة متقدّمة "كما هي". وفي حدود ما يسمح بيه القانون، إحنا مش مسؤولين عن أي خسائر غير مباشرة أو أرباح أو بيانات ضايعة، وأقصى مسؤولية علينا هي المبلغ اللي دفعته لينا في آخر 12 شهر قبل المطالبة.',
      ],
    },
    {
      id: 'changes',
      title: '9. تعديل الشروط',
      paragraphs: [`ممكن نحدّث الشروط دي. ولو التغيير كبير هنبلّغك بالإيميل أو في لوحة التحكم. عندك سؤال؟ ابعت على ${CONTACT_EMAIL}.`],
    },
  ],
}

export const legalDocs = {
  privacy: { en: privacyEn, ar: privacyAr },
  deletion: { en: deletionEn, ar: deletionAr },
  terms: { en: termsEn, ar: termsAr },
} satisfies Record<string, Record<Lang, LegalDoc>>

export type LegalDocKey = keyof typeof legalDocs
