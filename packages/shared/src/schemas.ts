import { z } from 'zod';
import { PLAN_IDS } from './plans.js';
import { PROVIDER_IDS } from './providers.js';

// ---------- Auth ----------
/** Affiliate coupon code: stored uppercase; letters, digits, - and _ (3–32). */
export const couponCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9_-]{2,31}$/, 'Use 3–32 letters, digits, - or _');

/** Free text from a URL: anything unusable is dropped instead of failing the signup. */
const attrText = (max: number) =>
  z
    .string()
    .trim()
    .transform((v) => v.slice(0, max) || undefined)
    .optional()
    .catch(undefined);

/** Where a signup came from, as the browser remembered it from the landing link. */
export const attributionSchema = z.object({
  utmSource: attrText(100),
  utmMedium: attrText(100),
  utmCampaign: attrText(100),
  utmTerm: attrText(100),
  utmContent: attrText(100),
  referrer: attrText(300),
  coupon: couponCodeSchema.optional().catch(undefined),
});
export type Attribution = z.infer<typeof attributionSchema>;

export const signupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8, 'At least 8 characters').max(200),
  businessName: z.string().trim().max(120).optional(),
  attribution: attributionSchema.optional().catch(undefined),
});

const paidPlan = z.enum(['STARTER', 'GROWTH']);

export const couponCreateSchema = z.object({
  /** empty = generate one */
  code: z
    .string()
    .trim()
    .transform((v) => v || undefined)
    .pipe(couponCodeSchema.optional())
    .optional(),
  affiliateName: z.string().trim().min(2, 'Who is this coupon for?').max(80),
  note: z
    .string()
    .trim()
    .max(200)
    .transform((v) => v || null)
    .nullable()
    .optional(),
  percentOff: z.number().int().min(1, 'At least 1%').max(90, 'At most 90%'),
  maxRedemptions: z.number().int().min(1).max(1_000_000).nullable().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
  /** empty = every paid plan */
  plans: z.array(paidPlan).max(2).default([]),
  oncePerUser: z.boolean().default(true),
});
export const couponUpdateSchema = couponCreateSchema
  .omit({ code: true })
  .partial()
  .extend({ active: z.boolean().optional() });

export const couponCheckSchema = z.object({ code: couponCodeSchema, plan: paidPlan });

/** Price after an affiliate coupon, whole rupees, never below ₹1. */
export const discountedPrice = (priceInr: number, percentOff: number) =>
  Math.max(1, Math.round((priceInr * (100 - percentOff)) / 100));
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(200).email(),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const verifyEmailSchema = z.object({ token: z.string().min(20).max(200) });
export const emailOnlySchema = z.object({ email: z.string().trim().toLowerCase().max(200).email() });
export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: z.string().min(8, 'At least 8 characters').max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(8).max(200),
});

// ---------- Agent ----------
export const TONES = ['friendly', 'professional', 'casual', 'enthusiastic', 'empathetic', 'concise'] as const;

export const personalitySchema = z.object({
  name: z.string().trim().min(1).max(60),
  businessName: z.string().trim().max(120).default(''),
  tone: z.enum(TONES),
  language: z.string().trim().max(60).default('Auto-detect'),
  greeting: z.string().max(500).default(''),
  instructions: z.string().max(4000).default(''),
  emojis: z.boolean().default(true),
  replyLength: z.enum(['short', 'medium', 'detailed']).default('short'),
  isActive: z.boolean().default(true),
});
export type PersonalityInput = z.infer<typeof personalitySchema>;

export const knowledgeSchema = z.object({
  businessDetails: z.string().max(20000).default(''),
  productsServices: z.string().max(20000).default(''),
  commonQuestions: z.string().max(20000).default(''),
});
export type KnowledgeInput = z.infer<typeof knowledgeSchema>;

export const bossNumbersSchema = z.object({
  bossNumbers: z
    .array(
      z
        .string()
        .trim()
        .regex(/^\+?\d{7,15}$/, 'Use international format, e.g. +919876543210'),
    )
    .max(5),
});

// ---------- API keys ----------
export const apiKeySchema = z.object({
  provider: z.enum(PROVIDER_IDS),
  model: z.string().trim().min(1).max(120),
  apiKey: z.string().trim().min(8).max(400).optional(),
  makeActive: z.boolean().default(true),
});
export type ApiKeyInput = z.infer<typeof apiKeySchema>;

/** Optional second model, used when the main one fails (provider null = no fallback). */
export const fallbackModelSchema = z.object({
  provider: z.enum(PROVIDER_IDS).nullable(),
  model: z.string().trim().min(1).max(120).optional(),
});

// ---------- Skills ----------
export const SKILL_CATEGORIES = [
  'Customer Support',
  'Sales & Marketing',
  'Scheduling',
  'Communication',
  'Analytics',
  'Industry Specific',
  'Education',
  'Custom',
] as const;
export type SkillCategory = (typeof SKILL_CATEGORIES)[number];

export const TOOL_NAMES = [
  'book_appointment',
  'capture_lead',
  'send_email',
  'search_drive',
  'read_doc',
  'read_sheet',
  'search_knowledge',
  'search_products',
  'get_product',
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

export const skillToggleSchema = z.object({ enabled: z.boolean() });

export const skillUpsertSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/, 'lowercase letters, numbers and dashes'),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().min(5).max(400),
  category: z.enum(SKILL_CATEGORIES),
  icon: z.string().trim().max(40).default('sparkles'),
  promptFragment: z.string().trim().min(10).max(4000),
  tools: z.array(z.enum(TOOL_NAMES)).default([]),
  isPublic: z.boolean().default(false),
});
export type SkillUpsertInput = z.infer<typeof skillUpsertSchema>;

export const skillGenerateSchema = z.object({
  description: z.string().trim().min(10).max(2000),
});

// ---------- Channels ----------
export const telegramChannelSchema = z.object({
  botToken: z
    .string()
    .trim()
    .regex(/^\d{5,}:[A-Za-z0-9_-]{30,}$/, 'That does not look like a Telegram bot token'),
});

export const whatsappQrChannelSchema = z.object({
  name: z.string().trim().max(60).default('WhatsApp'),
});

export const whatsappCloudChannelSchema = z.object({
  phoneNumberId: z
    .string()
    .trim()
    .regex(/^\d{6,30}$/),
  /** required: we subscribe the app to this account so customer messages reach the webhook */
  businessAccountId: z
    .string()
    .trim()
    .regex(/^\d{6,30}$/, 'Paste the WhatsApp Business Account ID (digits only)'),
  accessToken: z.string().trim().min(20).max(1000),
  appSecret: z.string().trim().min(16).max(200),
  displayPhone: z.string().trim().max(30).optional(),
});

// ---------- Appointments ----------
export const appointmentUpdateSchema = z.object({
  status: z.enum(['CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW']),
});

// ---------- Integrations ----------
export const TOOLKITS = ['gmail', 'googlecalendar', 'googlesheets', 'googledrive', 'googledocs'] as const;
export type Toolkit = (typeof TOOLKITS)[number];

export const integrationRequestSchema = z.object({
  toolName: z.string().trim().min(2).max(80),
  useCase: z.string().trim().min(5).max(1000),
});

export const googleCredentialsSchema = z.object({
  clientId: z
    .string()
    .trim()
    .regex(/^[\w-]+\.apps\.googleusercontent\.com$/, 'Client ID should end with .apps.googleusercontent.com'),
  clientSecret: z.string().trim().min(10).max(200),
});

export const googleConnectSchema = z.object({
  services: z.array(z.enum(TOOLKITS)).min(1, 'Pick at least one Google service'),
});

export const googleSettingsSchema = z.object({
  calendarId: z.string().trim().max(200).optional(),
});

export const agentSheetSchema = z.object({
  sheet: z.string().trim().min(10, 'Paste the Google Sheet link').max(500),
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(500).default(''),
  purpose: z.enum(['LEADS', 'LOOKUP']),
  tab: z.string().trim().max(100).optional(),
});
export type AgentSheetInput = z.infer<typeof agentSheetSchema>;

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s-]{7,20}$/, 'Enter a valid phone number'),
  email: z.string().trim().email().max(200).optional().or(z.literal('')),
  business: z.string().trim().max(120).optional(),
  message: z.string().trim().min(5).max(2000),
});
export type ContactInput = z.infer<typeof contactSchema>;

// ---------- Billing ----------
export const checkoutSchema = z.object({
  plan: z.enum(['STARTER', 'GROWTH']),
  /** billing country (ISO 3166-1 alpha-2); India gets INR and UPI */
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, 'Choose a country')
    .default('IN'),
  /** optional and unused: Dodo Payments collects the phone number itself when it needs one */
  phone: z.string().trim().max(20).optional(),
  /** affiliate coupon; checked again on the server */
  coupon: z
    .string()
    .trim()
    .transform((v) => v || undefined)
    .pipe(couponCodeSchema.optional())
    .optional(),
});

// ---------- Admin ----------
export const adminUserQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  plan: z.enum(PLAN_IDS).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'PENDING']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20),
});

export const adminUserUpdateSchema = z.object({
  plan: z.enum(PLAN_IDS).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  extendTrialHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 90)
    .optional(),
  role: z.enum(['USER', 'ADMIN']).optional(),
  verifyEmail: z.literal(true).optional(),
  approve: z.literal(true).optional(),
});

export const featureFlagSchema = z.object({
  key: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9_.-]+$/),
  description: z.string().trim().max(300).default(''),
  enabled: z.boolean().default(false),
  plans: z.array(z.enum(PLAN_IDS)).default([]),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(30),
});

// ---------- Plans (admin) ----------
const limitNum = z.number().int().min(0).max(10_000_000).nullable();
export const planUpdateSchema = z.object({
  name: z.string().trim().min(2).max(40),
  tagline: z.string().trim().max(120).default(''),
  priceInr: z.number().int().min(0).max(1_000_000),
  durationDays: z.number().int().min(1).max(366),
  popular: z.boolean().default(false),
  features: z.array(z.string().trim().min(1).max(120)).max(15).default([]),
  /** Dodo Payments product id (pdt_…); empty = not on sale online */
  dodoProductId: z
    .string()
    .trim()
    .transform((v) => v || null)
    .pipe(
      z
        .string()
        .regex(/^pdt_[A-Za-z0-9_-]{4,64}$/, 'Paste the product ID from Dodo Payments (pdt_…)')
        .nullable(),
    )
    .nullable()
    .default(null),
  limits: z.object({
    channels: limitNum,
    whatsappSessions: z.number().int().min(0).max(50),
    messagesPerMonth: limitNum,
    skills: limitNum,
    channelTypes: z.array(z.enum(['TELEGRAM', 'WHATSAPP_QR', 'WHATSAPP_CLOUD'])).min(1),
    templates: z.boolean(),
    contactRepliesPerHour: z.number().int().min(1).max(10_000).default(20),
    contactRepliesPerDay: z.number().int().min(1).max(100_000).default(60),
    knowledgeDocs: z.number().int().min(0).max(10_000).default(3),
    knowledgeChars: z.number().int().min(0).max(100_000_000).default(200_000),
    productSources: z.number().int().min(0).max(100).default(1),
    productRows: z.number().int().min(0).max(100_000).default(500),
    flows: limitNum.default(1),
  }),
});
export type PlanUpdateInput = z.infer<typeof planUpdateSchema>;

// ---------- Agent documents (Google Docs allow-list) ----------
export const agentDocSchema = z.object({
  /** Google Docs link or document id */
  doc: z.string().trim().min(10).max(500),
});

export const contactUpdateSchema = z.object({ blocked: z.boolean() });

// ---------- Knowledge documents (Features v2 Phase 2) ----------
export const knowledgeDocPatchSchema = z
  .object({
    enabled: z.boolean().optional(),
    name: z.string().trim().min(1).max(200).optional(),
  })
  .refine((v) => v.enabled !== undefined || v.name !== undefined, 'Nothing to change');
export const knowledgeSearchSchema = z.object({ query: z.string().trim().min(1).max(500) });

// ---------- Products (Features v2 Phase 3) ----------
export const PRODUCT_FIELDS = [
  'name',
  'price',
  'currency',
  'sku',
  'stock',
  'category',
  'description',
  'imageUrl',
] as const;
export type ProductField = (typeof PRODUCT_FIELDS)[number];
export type ProductColumnMap = Partial<Record<ProductField, string>>;

export const productColumnMapSchema = z
  .object(Object.fromEntries(PRODUCT_FIELDS.map((f) => [f, z.string().trim().max(100).optional()])))
  .refine(
    (m) => !!m.name,
    'Choose the column with the product name',
  ) as unknown as z.ZodType<ProductColumnMap>;

const productSourceTarget = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('GOOGLE_SHEET'),
    /** Google Sheets link or id (owner's Google connection) */
    sheet: z.string().trim().min(10).max(500),
    tab: z.string().trim().max(100).optional(),
  }),
  z.object({
    kind: z.literal('PUBLIC_CSV'),
    /** public docs.google.com/spreadsheets link */
    url: z.string().trim().min(10).max(500),
  }),
]);

export const productPreviewSchema = z.intersection(
  productSourceTarget,
  z.object({ headerRow: z.number().int().min(1).max(20).default(1) }),
);

export const productSourceSchema = z.intersection(
  productSourceTarget,
  z.object({
    name: z.string().trim().min(2).max(60),
    headerRow: z.number().int().min(1).max(20).default(1),
    columnMap: productColumnMapSchema,
    autoSync: z.boolean().default(true),
  }),
);
export type ProductSourceInput = z.infer<typeof productSourceSchema>;

export const productSourcePatchSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  autoSync: z.boolean().optional(),
  columnMap: productColumnMapSchema.optional(),
  headerRow: z.number().int().min(1).max(20).optional(),
});

export const productSearchSchema = z.object({
  query: z.string().trim().max(300).default(''),
  maxPrice: z.number().min(0).max(1e10).optional(),
  category: z.string().trim().max(100).optional(),
});

// ---------- Knowledge sources (v3) ----------
export const KNOWLEDGE_PURPOSES = ['INFORMATION', 'PRODUCTS'] as const;
export type KnowledgePurpose = (typeof KNOWLEDGE_PURPOSES)[number];

/** Text fields sent with a spreadsheet upload (multipart). */
export const spreadsheetUploadSchema = z.object({
  purpose: z.enum(KNOWLEDGE_PURPOSES),
  name: z.string().trim().min(1).max(200).optional(),
  sheet: z.string().trim().max(100).optional(),
  headerRow: z.coerce.number().int().min(1).max(20).default(1),
  /** products only: JSON column map */
  columnMap: z.string().max(4000).optional(),
  /** products only: replace the rows of this existing file catalogue */
  sourceId: z.string().max(40).optional(),
});

export const spreadsheetPreviewFieldsSchema = z.object({
  sheet: z.string().trim().max(100).optional(),
  headerRow: z.coerce.number().int().min(1).max(20).default(1),
});

/** A linked Google Sheet / public sheet used as Information (products use /products/sources). */
export const knowledgeSheetSchema = z.intersection(
  z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('GOOGLE_SHEET'),
      sheet: z.string().trim().min(10).max(500),
      tab: z.string().trim().max(100).optional(),
    }),
    z.object({ kind: z.literal('PUBLIC_CSV'), url: z.string().trim().min(10).max(500) }),
  ]),
  z.object({
    name: z.string().trim().min(1).max(200),
    headerRow: z.number().int().min(1).max(20).default(1),
    autoSync: z.boolean().default(true),
  }),
);

export const knowledgeSourcePatchSchema = z
  .object({
    enabled: z.boolean().optional(),
    name: z.string().trim().min(1).max(200).optional(),
    autoSync: z.boolean().optional(),
  })
  .refine(
    (v) => v.enabled !== undefined || v.name !== undefined || v.autoSync !== undefined,
    'Nothing to change',
  );
