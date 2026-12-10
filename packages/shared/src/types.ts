import type { PlanId } from './plans.js';
import type { ProviderId } from './providers.js';
import type { SkillCategory, Toolkit, ToolName } from './constants.js';

export type Role = 'USER' | 'ADMIN';
export type ChannelType = 'TELEGRAM' | 'WHATSAPP_QR' | 'WHATSAPP_CLOUD';
export type ChannelStatus = 'DISCONNECTED' | 'CONNECTING' | 'QR' | 'CONNECTED' | 'ERROR';

export interface MeDTO {
  id: string;
  email: string;
  name: string;
  role: Role;
  plan: PlanId;
  status: 'ACTIVE' | 'SUSPENDED';
  trialEndsAt: string | null;
  planActive: boolean;
  /** false until an admin grants access */
  approved: boolean;
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
  impersonatedBy: { id: string; email: string } | null;
  createdAt: string;
  /** v2 feature flags (flows, knowledge_docs, product_sheets) */
  features: { flows: boolean; knowledge_docs: boolean; product_sheets: boolean };
}

export type PaymentStatus = 'CREATED' | 'PAID' | 'FAILED' | 'CANCELLED' | 'REFUNDED' | 'REVIEW';

/** One plan purchase (billing history, admin user detail, return-page polling). */
export interface PaymentDTO {
  orderId: string;
  plan: PlanId;
  /** expected price in rupees, before tax */
  amountInr: number;
  durationDays: number;
  status: PaymentStatus;
  /** "dodo"; older rows keep the previous provider's name (read-only history) */
  provider: string;
  /** Dodo payment id (pay_…) */
  providerPaymentId: string | null;
  currency: string;
  /** charged by the provider, smallest unit, tax included */
  amountPaidMinor: number | null;
  taxMinor: number | null;
  error: string | null;
  paidAt: string | null;
  refundedAt: string | null;
  createdAt: string;
  /** affiliate coupon used; amountInr is then the discounted price */
  couponCode: string | null;
  discountPercent: number | null;
  /** plan price before the coupon */
  listPriceInr: number | null;
}

export interface ChannelDTO {
  id: string;
  type: ChannelType;
  name: string;
  status: ChannelStatus;
  externalId: string | null;
  lastError: string | null;
  /** whether the AI agent replies on this channel */
  aiEnabled: boolean;
  webhookUrl: string | null;
  verifyToken?: string | null;
  createdAt: string;
}

export interface SkillDTO {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: SkillCategory;
  icon: string;
  tools: ToolName[];
  isPublic: boolean;
  isCustom: boolean;
  enabled: boolean;
  promptFragment?: string;
}

export interface ApiKeyDTO {
  provider: ProviderId;
  model: string;
  last4: string;
  isActive: boolean;
  updatedAt: string;
}

export interface GoogleStatusDTO {
  credentialsSaved: boolean;
  clientIdHint: string | null;
  connected: boolean;
  email: string | null;
  status: 'CONNECTED' | 'PENDING' | 'DISCONNECTED' | 'ERROR';
  services: Toolkit[];
  lastError: string | null;
  connectedAt: string | null;
  redirectUri: string;
  settings: { calendarId?: string };
}

export interface AgentSheetDTO {
  id: string;
  spreadsheetId: string;
  tab: string | null;
  name: string;
  description: string;
  purpose: 'LEADS' | 'LOOKUP';
  title: string;
  url: string;
  createdAt: string;
}

export interface ConversationDTO {
  id: string;
  channelId: string;
  channelStatus: ChannelStatus;
  channelType: ChannelType;
  channelName: string;
  contact: { id: string; name: string | null; externalId: string; phone: string | null; blocked: boolean };
  lastMessage: string | null;
  lastMessageAt: string;
  messageCount: number;
  /** inbox list only: the newest message came from the customer */
  needsReply?: boolean;
  /** inbox list only: a flow is running in this chat */
  flowActive?: boolean;
  /** contact tags (Tag contact node) */
  tags?: string[];
}

export interface MessageDTO {
  id: string;
  direction: 'IN' | 'OUT';
  role: 'USER' | 'ASSISTANT' | 'OWNER' | 'SYSTEM';
  content: string;
  status: string;
  /** why an outgoing message failed */
  error: string | null;
  createdAt: string;
  toolCalls?: { name: string; ok: boolean }[] | null;
  /** sent by a flow */
  flow?: boolean;
  /** inbound voice note: content is its transcript once 'done' */
  voice?: 'pending' | 'done' | 'failed' | null;
}

export interface DashboardDTO {
  impact: {
    messagesHandled: number;
    minutesSaved: number;
    moneySavedInr: number;
    tokensUsed: number;
    availability: string;
  };
  stats: {
    messagesToday: number;
    conversationsToday: number;
    newUsersToday: number;
    replyRate: number;
    totalMessages: number;
    uniqueUsers: number;
    userMessages: number;
    botReplies: number;
  };
  checklist: {
    customized: boolean;
    aiKey: boolean;
    channel: boolean;
    testMessage: boolean;
    knowledge: boolean;
    flow: boolean;
  };
  /** last 30 days, oldest first (UTC days) */
  series: {
    date: string;
    messagesIn: number;
    messagesOut: number;
    conversations: number;
    aiReplies: number;
    leads: number;
    flowRuns: number;
  }[];
  recentConversations: ConversationDTO[];
  activeSkills: { slug: string; name: string; icon: string }[];
  channels: ChannelDTO[];
  agent: {
    name: string;
    isActive: boolean;
    provider: string | null;
    model: string | null;
    planActive: boolean;
  };
  usage: { messagesThisMonth: number; messageLimit: number };
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface KnowledgeDocumentDTO {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  status: 'PROCESSING' | 'READY' | 'FAILED';
  error: string | null;
  pages: number | null;
  charCount: number;
  chunkCount: number;
  enabled: boolean;
  sourceKind: 'FILE' | 'SHEET_FILE' | 'GOOGLE_SHEET' | 'PUBLIC_SHEET';
  /** linked sheet URL (Google / public sheets) */
  sourceUrl: string | null;
  rowCount: number | null;
  autoSync: boolean;
  lastSyncedAt: string | null;
  createdAt: string;
}

export interface ProductSourceDTO {
  id: string;
  name: string;
  kind: 'GOOGLE_SHEET' | 'PUBLIC_CSV' | 'FILE_UPLOAD';
  url: string | null;
  tab: string | null;
  headerRow: number;
  columnMap: Record<string, string>;
  status: 'PENDING' | 'SYNCING' | 'READY' | 'FAILED';
  lastSyncedAt: string | null;
  rowCount: number;
  error: string | null;
  autoSync: boolean;
  createdAt: string;
}

export interface ProductDTO {
  name: string;
  price: number | null;
  currency: string | null;
  sku: string | null;
  stock: number | null;
  category: string | null;
  description: string | null;
  imageUrl: string | null;
}
