/** Plain lists shared by the schemas and the web app. No zod here: pages import this without the validator. */

export const TONES = ['friendly', 'professional', 'casual', 'enthusiastic', 'empathetic', 'concise'] as const;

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

export const TOOLKITS = ['gmail', 'googlecalendar', 'googlesheets', 'googledrive', 'googledocs'] as const;
export type Toolkit = (typeof TOOLKITS)[number];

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
