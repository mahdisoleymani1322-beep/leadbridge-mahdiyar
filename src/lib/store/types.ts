/**
 * تایپ‌های مشترک لایه‌ی ذخیره‌سازی CRM — «LeadBridge مهدیار».
 *
 * نکته‌ی معماری (حفظ‌شده از نسخه‌ی بلاگ): کل سیستم فقط با interface
 * `LeadStore` کار می‌کند (الگوی Adapter). دو پیاده‌سازی داریم: Supabase
 * (پروداکشن، طبق نقشه‌راه §9) و حافظه‌ی موقت (اجرای محلی/تست بدون تنظیمات).
 * ایجنت‌ها و ارکستریتور هیچ‌وقت مستقیم به دیتابیس وصل نمی‌شوند.
 *
 * تایپ‌ها camelCase‌اند و ستون‌های دیتابیس snake_case؛ تبدیل در supabase.ts.
 */

/* ── حذف نرم ─────────────────────────────────────────────── */

/**
 * دو ستونی که هر موجودیتِ قابل‌حذف دارد.
 *
 * چرا حذف واقعی انجام نمی‌شود: `leads.dedup_key` یکتاست و `discovery.ts` پیش
 * از درج هر لید `findLeadByDedupKey` می‌زند. پاک‌کردن ردیف، کلید را آزاد
 * می‌کند و **کشف بعدی همان کسب‌وکار را دوباره می‌آورد**. با علامت‌گذاری،
 * کلید اشغال می‌ماند و رستاخیز خودبه‌خود جلویش گرفته می‌شود.
 *
 * `deletedBatch` دسته‌ی یک حذف آبشاری را نگه می‌دارد: حذف یک کمپین ده‌ها
 * ردیف را در شش جدول علامت می‌زند و بازگردانی باید دقیقاً همان دسته را
 * برگرداند. تکیه بر برابری `deletedAt` شکننده است چون هر آپدیت زمان کمی
 * متفاوتی می‌گیرد؛ یک uuid که یک‌بار ساخته می‌شود قطعی است.
 *
 * جزئیات کامل در `supabase/migrations/006_soft_delete.sql`.
 */
export type SoftDeleteFields = {
  deletedAt: string | null;
  deletedBatch: string | null;
};

/** موجودیت‌هایی که مستقیم حذف می‌شوند (بقیه آبشاری حذف می‌شوند) */
export type TrashKind = "campaign" | "lead" | "message" | "conversation" | "lesson";

/**
 * نتیجه‌ی یک حذف یا بازگردانی.
 *
 * `missing` عمداً جداست: اگر از ۲۰ شناسه ۳ تا پیدا نشود، رابط باید بگوید
 * «۱۷ حذف شد، ۳ مورد پیدا نشد» نه «انجام شد».
 */
export type DeleteResult = {
  batch: string;
  counts: Partial<Record<"campaigns" | "leads" | "messages" | "conversations" | "lessons" | "agentRuns" | "audit", number>>;
  missing: string[];
};

/** یک دسته‌ی حذف‌شده، آماده‌ی نمایش در صفحه‌ی سطل زباله */
export type TrashBatch = {
  batch: string;
  deletedAt: string;
  kind: TrashKind;
  counts: DeleteResult["counts"];
  /** نام چند مورد اول — تا مالک بفهمد کدام دسته است */
  labels: string[];
};

/* ── کمپین ───────────────────────────────────────────────── */

export type CampaignStatus = "active" | "paused";

/** یک کمپین = یک بازار هدف + شهر + خدمت اصلی + سقف‌های روزانه */
export type Campaign = {
  id: string;
  name: string;
  /** شناسه‌ی بازار هدف (ICP) — از config.MARKETS */
  market: string;
  /** شهر هدف (پیش‌فرض: config.DEFAULT_CITY) */
  city: string;
  /**
   * خدمت اصلی کمپین — یکی از ۷ خدمت مهدیار، یا `all`.
   *
   * ⚠️ این فیلد عمداً **بی‌اثر** است و هیچ ایجنتی نمی‌خواندش: `service-match`
   * همیشه آزادانه از هر ۷ خدمت انتخاب می‌کند، چون آزادی انتخاب همان چیزی است
   * که شخصی‌سازی را ممکن می‌کند. اینجا فقط به‌عنوان یادداشت کمپین می‌ماند.
   */
  primaryService: string;
  dailyDiscoveryLimit: number;
  dailyMessageLimit: number;
  status: CampaignStatus;
  createdAt: string;
} & SoftDeleteFields;

/**
 * مکان‌نمای پیشرفت کشف — «اجرای قبل تا کجا رفت».
 *
 * چرا وجود دارد: تا قبل از این، `runDiscovery(campaignId)` یک تابع خالص از
 * (بازار، شهر، سقف) بود. اجرای N+1 هیچ خبری از اجرای N نداشت، و چون هیچ‌کدام
 * از منابع ترتیب تصادفی ندارند (Overpass اصلاً OFFSET ندارد، نقشه‌ی جست‌وجو
 * همیشه از plan[0] شروع می‌شد)، **هر فشردن دکمه دقیقاً همان ۲۰ کسب‌وکار قبلی
 * را می‌آورد**. مالک ۲۰ تکراری و ۰ لید تازه می‌دید.
 *
 * عمداً روی خود ردیف کمپین به‌صورت jsonb ذخیره می‌شود، نه یک جدول جدا:
 * رابطه ۱:۱ است، در هر اجرا فقط یک‌بار خوانده و یک‌بار نوشته می‌شود، و هیچ‌وقت
 * فیلتر/join نمی‌شود. جزئیات در `supabase/migrations/007_discovery_cursor.sql`.
 *
 * `v` نسخه‌ی شکل داده است: اگر روزی فیلدها عوض شدند، مکان‌نمای قدیمی دور ریخته
 * و از نو ساخته می‌شود — به‌مراتب بهتر از خواندن فیلدی که معنایش عوض شده.
 *
 * مرز جغرافیایی (`bbox`) عمداً **ساختاری** اینجا اعلام شده و از
 * `integrations/openstreetmap` وارد نشده: لایه‌ی ذخیره‌سازی نباید به لایه‌ی
 * یکپارچه‌سازی وابسته شود، وگرنه تعویض منبع نقشه، تایپ دیتابیس را می‌شکند.
 */
export type DiscoveryCursor = {
  /** نسخه‌ی شکل داده — نسخه‌ی ناشناخته دور ریخته می‌شود */
  v: 1;
  /** شهر و بازارِ لحظه‌ی ساخت — اگر کمپین عوض شده باشد، مکان‌نما بی‌اعتبار است */
  city: string;
  market: string;
  /** مرز شهر از Nominatim — کش می‌شود تا هر اجرا دوباره ژئوکد نکند */
  bbox: { south: number; north: number; west: number; east: number } | null;
  /** اندیس کاشی بعدیِ مرز شهر برای Overpass (در فهرست مرتب‌شده‌ی مرکز‌به‌بیرون) */
  osmTile: number;
  /** اندیس جفت بعدی در نقشه‌ی جست‌وجوی وب (Tavily) */
  webPlan: number;
  /** اندیس عبارت بعدی برای Google Places Text Search */
  placesTermIndex: number;
  /** توکن صفحه‌ی بعدی همان عبارت (اگر مانده باشد) */
  placesPageToken: string | null;
  /** اندیس جفت بعدی در نقشه‌ی جست‌وجوی Google Programmable Search */
  googleSearchIndex: number;
  /** چند دور کامل روی منابع زده شده — برای اطلاع مالک، نه برای منطق */
  laps: number;
  lastRunAt: string | null;
};

/* ── لید ─────────────────────────────────────────────────── */

/** وضعیت لید — دقیقاً State Machine نقشه‌راه §10 */
export type LeadStatus =
  | "NEW"
  | "VALIDATING"
  | "INVALID"
  | "DUPLICATE"
  | "ANALYZING"
  /**
   * دروازه‌ی توان مالی نگه‌اش داشت — **هیچ توکنی خرج نشده**.
   * جدا از NURTURE است: NURTURE نتیجه‌ی یک تحلیل واقعی است، این یعنی هنوز
   * تحلیل نشده و سهمیه‌ی مدل صرف لیدهای بهتر شده. همیشه قابل تحلیل دستی است.
   */
  | "LOW_VALUE"
  | "SCORED"
  | "REJECTED"
  | "NURTURE"
  | "READY_FOR_MESSAGE"
  | "MESSAGE_DRAFTED"
  | "MESSAGE_REVIEW"
  | "APPROVED"
  | "SENT"
  | "REPLIED"
  | "HANDOVER_READY"
  | "HANDED_OVER";

/** راه‌های ارتباط مجازی استخراج‌شده از داده‌ی عمومی لید */
export type ContactChannels = {
  instagram?: string;
  whatsapp?: string;
  telegram?: string;
  email?: string;
  siteForm?: string;
  phone?: string;
};

/** کانالی که پیام از آن می‌رود — کلید ContactChannels */
export type ChannelKey = keyof ContactChannels;

export type Lead = {
  id: string;
  campaignId: string | null;
  businessName: string;
  industry: string | null;
  city: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  instagramHandle: string | null;
  contactChannels: ContactChannels;
  preferredChannel: ChannelKey | null;
  /** منبع کشف: google_places | manual | ... */
  source: string;
  sourceUrl: string | null;
  /** شناسه‌ی Google Places (برای حذف تکراری و Place Details) */
  placeId: string | null;
  rating: number | null;
  reviewsCount: number | null;
  status: LeadStatus;
  /** امتیاز نهایی (۰ تا ۱۰۰) پس از Scoring */
  score: number | null;
  confidence: number | null;
  /**
   * تخمین توان مالی (۰ تا ۱۰۰) از نشانه‌های عمومی — agents/affluence.ts.
   * فقط برای اولویت‌بندی صف کار؛ **هرگز وارد متن پیام نمی‌شود** چون درآمد
   * واقعی از داده‌ی عمومی قابل‌دانستن نیست.
   */
  affluenceScore: number | null;
  /** توضیح خوانای سیگنال‌هایی که به affluenceScore رسیدند */
  affluenceSignals: string[];
  /**
   * یافته‌ی **دستی** بررسی پیج اینستاگرام.
   * تحلیل خودکار پیج به IG_ACCESS_TOKEN نیاز دارد که هنوز ست نشده؛ تا آن
   * موقع این فیلد جای رسمی ثبت مشاهده‌ی انسانی است و مثل «مشاهده‌ی قطعی»
   * وارد پرامپت تحلیل و نویسنده می‌شود.
   */
  igNote: string | null;
  igNoteAt: string | null;
  /**
   * لید را انسان دستی به «فهرست منتخب» فرستاده.
   *
   * چرا جدا از status: انتخاب انسانی یک **بُعد مستقل** از وضعیت پردازش است.
   * یک لید می‌تواند هم‌زمان منتخب و در هر مرحله‌ای از خط تولید باشد. اگر آن را
   * وارد State Machine می‌کردیم، هر انتخاب یا لغو انتخاب مسیر پردازش را
   * به‌هم می‌ریخت.
   */
  shortlisted: boolean;
  shortlistedAt: string | null;
  doNotContact: boolean;
  /** کلید یکتاسازی برای حذف تکراری (place_id یا تلفن نرمال‌شده) */
  dedupKey: string;
  createdAt: string;
  updatedAt: string;
} & SoftDeleteFields;

/* ── تحلیل لید (خروجی ایجنت Lead Analysis) ────────────────── */

export type LeadAnalysis = {
  id: string;
  leadId: string;
  businessSummary: string;
  targetCustomer: string;
  /** درد اصلی و مشخص همان کسب‌وکار — قلب شخصی‌سازی پیام */
  painPoint: string;
  needSignals: string[];
  evidence: string[];
  uncertainties: string[];
  brandTone: string;
  /** خدمت پیشنهادی — یکی از ۷ خدمت مهدیار */
  recommendedService: string;
  riskFlags: string[];
  confidence: number;
  agentVersion: string;
  createdAt: string;
};

/* ── نمونه‌کار (مخزن انتخاب برای اتچ) ─────────────────────── */

export type PortfolioItem = {
  id: string;
  title: string;
  industry: string;
  /** خدمت مرتبط — یکی از ۷ خدمت مهدیار */
  service: string;
  style: string;
  publicUrl: string;
  approved: boolean;
  shareAllowed: boolean;
  tags: string[];
  createdAt: string;
};

/* ── پیام ────────────────────────────────────────────────── */

export type MessageStatus = "draft" | "approved" | "rejected" | "sent";

export type Message = {
  id: string;
  leadId: string;
  /** کانال مجازی اولویت‌دار برای ارسال */
  targetChannel: ChannelKey | null;
  /** متن پیش‌نویس کانال مجازی */
  draftText: string;
  /** متن نهایی پس از ویرایش/تأیید انسانی */
  finalText: string | null;
  /** نسخه‌ی ایمیلی (اگر لید ایمیل داشته باشد) */
  emailSubject: string | null;
  emailText: string | null;
  status: MessageStatus;
  criticScore: number | null;
  /** درد هدف‌گرفته‌شده در پیام (برای شفافیت شخصی‌سازی) */
  painTargeted: string | null;
  /** نمونه‌کارهای پیشنهادی برای اتچ دستی کاربر */
  recommendedPortfolioIds: string[];
  approvedBy: string | null;
  /**
   * تاریخ تأیید و رد.
   *
   * تا قبل از فاز ۶ فقط `sentAt` وجود داشت و دو تصمیم دیگرِ انسان بی‌تاریخ
   * بودند — یعنی دفترچه‌ی تصمیم نمی‌توانست بگوید «کِی تأیید کردی».
   */
  approvedAt: string | null;
  rejectedAt: string | null;
  sentAt: string | null;
  createdAt: string;
} & SoftDeleteFields;

/* ── ثبت اجرای ایجنت/گام (برای نمایش زنده + هزینه) ─────────── */

export type AgentRunStatus = "running" | "done" | "error";

export type AgentRun = {
  id: string;
  leadId: string | null;
  /**
   * کمپین مربوطه — برای گروه‌بندی دفترچه‌ی تصمیم.
   * رکورد کشف `leadId: null` دارد (به یک لید خاص مربوط نیست)، پس بدون این
   * ستون هیچ راهی برای نسبت‌دادنش به کمپین نبود.
   */
  campaignId: string | null;
  agentName: string;
  status: AgentRunStatus;
  summary: string;
  output: unknown;
  tokenInput: number | null;
  tokenOutput: number | null;
  cost: number | null;
  durationMs: number | null;
  stopReason: string | null;
  errorCode: string | null;
  createdAt: string;
} & SoftDeleteFields;

/* ── درس (حافظه‌ی خودبهبودی — حفظ‌شده از نسخه‌ی بلاگ) ──────── */

export type LessonSource = "critic" | "human";

export type Lesson = {
  id: string;
  /** درس برای کدام ایجنت است */
  agent: string;
  lesson: string;
  source: LessonSource;
  active: boolean;
  createdAt: string;
} & SoftDeleteFields;

/* ── بازخورد انسانی روی لید/پیام ──────────────────────────── */

export type LeadFeedback = {
  id: string;
  leadId: string;
  messageId: string | null;
  rating: "up" | "down";
  comment: string;
  createdAt: string;
};

/* ── دفترچه‌ی تصمیم (audit_log) ────────────────────────────── */

/**
 * یک تصمیم ثبت‌شده — پایه‌ی صفحه‌ی CRM.
 *
 * جدول `audit_log` از فاز ۱ وجود داشت و تا فاز ۶ خالی ماند؛ ستون‌هایش دقیقاً
 * شکل یک دفترچه‌ی تصمیم است، پس به‌جای ساختن جدول تازه زنده شد.
 *
 * فقط از طریق `lib/audit.recordDecision()` نوشته می‌شود تا شکل رکوردها یکدست
 * بماند. تاریخچه‌ی **قبل از** فاز ۶ اینجا نیست و صفحه‌ی CRM آن را از
 * `agent_runs`/`campaigns`/`leads`/`messages` بازسازی می‌کند.
 */
export type AuditAction =
  | "campaign.created"
  | "discovery.run"
  | "lead.shortlisted"
  | "lead.unshortlisted"
  | "lead.replied"
  | "lead.converted"
  | "message.edited"
  | "message.approved"
  | "message.rejected"
  | "message.sent";

export type AuditEntry = {
  id: string;
  entityType: "campaign" | "lead" | "message";
  entityId: string | null;
  action: AuditAction;
  /** توضیح خوانا برای انسان — همان چیزی که در دفترچه نشان داده می‌شود */
  reason: string | null;
  beforeData: unknown;
  afterData: unknown;
  createdAt: string;
} & SoftDeleteFields;

/* ── گفت‌وگو / پیگیری لید ──────────────────────────────────── */

/** وضعیت گفت‌وگو با لید پس از ارسال پیام */
export type ConversationState = "no_reply" | "replied" | "meeting" | "closed";
export type ConversationSentiment = "positive" | "neutral" | "negative";

/**
 * ثبت پاسخ بیزینس و پیگیری — یک ردیف به‌ازای هر لید (upsert روی leadId).
 *
 * جدول `conversations` هم از فاز ۱ خالی مانده بود و ستون‌هایش دقیقاً همین
 * کار را می‌خواستند.
 *
 * جدا از `LeadFeedback` می‌ماند و با آن قاطی نمی‌شود: این «بیزینس چه گفت»
 * است، آن «کیفیت خودِ پیام ما چطور بود» (ورودی خام خودبهبودی).
 */
export type Conversation = {
  id: string;
  leadId: string;
  channel: ChannelKey | null;
  conversationState: ConversationState | null;
  summary: string | null;
  sentiment: ConversationSentiment | null;
  intent: string | null;
  nextAction: string | null;
  /** تاریخ پیگیری بعدی — برای بخش «پیگیری‌های سررسیدشده» */
  nextActionAt: string | null;
  handoverRequired: boolean;
  lastMessageAt: string | null;
  createdAt: string;
  updatedAt: string;
} & SoftDeleteFields;

/** بازه‌ی تاریخ برای کوئری‌های صفحه‌ی CRM (ISO؛ هر دو اختیاری) */
export type DateRange = { from?: string; to?: string };

/* ── قرارداد لایه‌ی ذخیره‌سازی ─────────────────────────────── */

export interface LeadStore {
  // کمپین‌ها
  createCampaign(c: Campaign): Promise<void>;
  updateCampaign(id: string, patch: Partial<Campaign>): Promise<void>;
  getCampaign(id: string): Promise<Campaign | null>;
  listCampaigns(): Promise<Campaign[]>;

  /* ── مکان‌نمای کشف ──
   *
   * هر دو متد **هرگز throw نمی‌کنند**. دلیلش یک قاعده‌ی سخت است: مکان‌نما یک
   * بهینه‌سازی است، نه داده‌ی حیاتی. اگر ستون `discovery_cursor` هنوز ساخته
   * نشده باشد (مهاجرت ۷ اجرا نشده)، کشف باید کامل کار کند و فقط پیشرفت را
   * تخمین بزند — نه اینکه کل دکمه‌ی «کشف لید» با ۵۰۰ بشکند.
   */

  /** مکان‌نمای کمپین، یا null اگر نبود/خطا داد */
  getDiscoveryCursor(campaignId: string): Promise<DiscoveryCursor | null>;
  /** ذخیره‌ی مکان‌نما. `false` یعنی ذخیره نشد (مثلاً ستون هنوز وجود ندارد). */
  saveDiscoveryCursor(campaignId: string, cursor: DiscoveryCursor): Promise<boolean>;

  // لیدها
  createLead(lead: Lead): Promise<void>;
  updateLead(id: string, patch: Partial<Lead>): Promise<void>;
  getLead(id: string): Promise<Lead | null>;
  findLeadByDedupKey(dedupKey: string): Promise<Lead | null>;
  /**
   * چند کلید یکتا را **در یک رفت‌وبرگشت** بررسی می‌کند.
   *
   * چرا لازم شد: جریان کشف قبلاً به‌ازای هر نامزد یک `findLeadByDedupKey` جدا
   * می‌زد — یعنی ۲۰ کوئری پشت‌سرهم. حالا که بررسی تکراری‌بودن باید **قبل از**
   * برش سقف روزانه انجام شود (روی ~۸۰ نامزد به‌جای ۲۰)، ۸۰ رفت‌وبرگشت سریالی
   * از بودجه‌ی ۴۵ ثانیه‌ای کشف چیزی باقی نمی‌گذاشت.
   *
   * ⚠️ دقیقاً مثل `findLeadByDedupKey`، ردیف‌های حذف‌شده را هم برمی‌گرداند —
   * این همان مکانیزم ضدرستاخیزِ مهاجرت ۰۰۶ است. `deletedAt` در خروجی هست تا
   * کشف بتواند «تکراری با ردیف زنده» را از «تکراری با ردیف سطل زباله» جدا
   * گزارش کند؛ مالک باید بداند چند تا از تکراری‌ها همان‌هایی‌اند که خودش پاک
   * کرده.
   *
   * @returns Map از کلید به شناسه‌ی لید. کلیدهای ناموجود در Map نیستند.
   */
  findExistingDedupKeys(
    keys: string[]
  ): Promise<Map<string, { id: string; deletedAt: string | null }>>;
  listLeads(opts?: {
    campaignId?: string;
    status?: LeadStatus;
    limit?: number;
    /** بازه بر اساس created_at — برای صفحه‌ی CRM */
    from?: string;
    to?: string;
  }): Promise<Lead[]>;

  // تحلیل لید
  upsertAnalysis(analysis: LeadAnalysis): Promise<void>;
  getAnalysis(leadId: string): Promise<LeadAnalysis | null>;

  // نمونه‌کارها
  listPortfolio(opts?: { service?: string; approvedOnly?: boolean }): Promise<PortfolioItem[]>;
  getPortfolioItem(id: string): Promise<PortfolioItem | null>;
  createPortfolioItem(item: PortfolioItem): Promise<void>;

  // پیام‌ها
  createMessage(msg: Message): Promise<void>;
  updateMessage(id: string, patch: Partial<Message>): Promise<void>;
  getMessage(id: string): Promise<Message | null>;
  listMessages(opts?: {
    leadId?: string;
    status?: MessageStatus;
    from?: string;
    to?: string;
  }): Promise<Message[]>;

  // ثبت اجرای ایجنت
  addAgentRun(run: AgentRun): Promise<void>;
  listAgentRuns(leadId?: string, limit?: number): Promise<AgentRun[]>;
  /**
   * اجراهای یک بازه‌ی زمانی — مستقل از لید.
   *
   * جدا از `listAgentRuns` است چون آن امضای لیدمحور در چند جای ارکستریتور
   * استفاده می‌شود و عوض‌کردنش بی‌دلیل پرریسک بود.
   */
  listAgentRunsBetween(opts: DateRange & { campaignId?: string; limit?: number }): Promise<AgentRun[]>;

  // درس‌ها (خودبهبودی)
  addLesson(lesson: Lesson): Promise<void>;
  listLessons(opts?: { agent?: string; activeOnly?: boolean }): Promise<Lesson[]>;
  deactivateLesson(id: string): Promise<void>;

  // بازخورد انسانی
  addFeedback(fb: LeadFeedback): Promise<void>;
  listFeedback(leadId?: string): Promise<LeadFeedback[]>;

  // دفترچه‌ی تصمیم (فقط از lib/audit.recordDecision نوشته می‌شود)
  addAudit(entry: AuditEntry): Promise<void>;
  listAudit(opts: DateRange & { entityType?: AuditEntry["entityType"]; limit?: number }): Promise<AuditEntry[]>;

  // گفت‌وگو/پیگیری لید — یک ردیف به‌ازای هر لید
  upsertConversation(c: Conversation): Promise<void>;
  getConversation(leadId: string): Promise<Conversation | null>;
  listConversations(opts?: DateRange & { leadId?: string; limit?: number }): Promise<Conversation[]>;

  /* ── حذف نرم و سطل زباله ──
   *
   * عمداً یک متد عمومی، نه پنج متد جدا (softDeleteLead، softDeleteMessage، …):
   * منطق آبشار در یک جا می‌ماند و پنج نسخه‌ی کمی متفاوت از آن ساخته نمی‌شود.
   *
   * همه‌ی متدهای `list*` بالا ردیف‌های حذف‌شده را کنار می‌گذارند. سه استثنای
   * عمدی که در پیاده‌سازی کامنت شده‌اند: `findLeadByDedupKey` (مکانیزم
   * ضدرستاخیز) و `getLead`/`getMessage`/`getCampaign` (بازگردانی به آن‌ها
   * نیاز دارد — به‌جایش روت‌ها `deletedAt` را چک می‌کنند).
   */

  /** علامت‌گذاری برای حذف + آبشار وابسته‌ها. یک `batch` برای کل عملیات. */
  softDelete(kind: TrashKind, ids: string[]): Promise<DeleteResult>;
  /** برگرداندن کل یک دسته — دقیقاً همان ردیف‌هایی که با هم رفتند */
  restoreBatch(batch: string): Promise<DeleteResult>;
  /** دسته‌های حذف‌شده، از جدید به قدیم */
  listTrash(limit?: number): Promise<TrashBatch[]>;
}
