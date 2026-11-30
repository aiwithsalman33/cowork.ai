/**
 * Adapted from wacrm (MIT, © 2026 Arnas Donauskas): src/lib/flows/templates.ts and the template
 * copy in messages/en.json (Welcome menu, FAQ bot, Lead capture). Changes: our node types,
 * WhatsApp/Telegram-friendly wording, phone instead of company in Lead capture, plus our own
 * Appointment request template.
 */
import type { FlowGraph, TriggerConfig, TriggerType } from './flows.js';

export interface FlowTemplate {
  id: string;
  name: string;
  description: string;
  triggerType: TriggerType;
  triggerConfig: TriggerConfig;
  graph: FlowGraph;
}

const at = (x: number, y: number) => ({ x, y });

export const FLOW_TEMPLATES: FlowTemplate[] = [
  {
    id: 'welcome_menu',
    name: 'Welcome menu',
    description: 'Greet new customers and route them: existing customers to your team, new ones to the AI.',
    triggerType: 'FIRST_MESSAGE',
    triggerConfig: { keywords: [], match: 'exact' },
    graph: {
      nodes: [
        { key: 'start', type: 'start', position: at(0, 0), config: { next: 'menu' } },
        {
          key: 'menu',
          type: 'send_buttons',
          position: at(0, 180),
          config: {
            text: 'Hi! 👋 Welcome. Are you an existing customer or new here?',
            footerText: 'Tap a button below to continue.',
            buttons: [
              { id: 'existing', title: 'Existing customer', next: 'tag_existing' },
              { id: 'new', title: 'New customer', next: 'tag_new' },
            ],
            saveAs: 'customer_type',
          },
        },
        {
          key: 'tag_existing',
          type: 'tag_contact',
          position: at(-320, 420),
          config: { mode: 'add', tag: 'existing customer', next: 'team' },
        },
        {
          key: 'tag_new',
          type: 'tag_contact',
          position: at(320, 420),
          config: { mode: 'add', tag: 'new customer', next: 'ai' },
        },
        {
          key: 'team',
          type: 'human_handoff',
          position: at(-320, 640),
          config: { text: 'Thanks! Someone from our team will reply here shortly.' },
        },
        { key: 'ai', type: 'ai_agent', position: at(320, 640), config: { note: 'New customer' } },
      ],
    },
  },
  {
    id: 'faq_bot',
    name: 'FAQ bot',
    description: 'Answer common questions automatically. The customer picks a topic from a list.',
    triggerType: 'KEYWORD',
    triggerConfig: { keywords: ['faq', 'help', 'menu'], match: 'exact' },
    graph: {
      nodes: [
        { key: 'start', type: 'start', position: at(0, 0), config: { next: 'list' } },
        {
          key: 'list',
          type: 'send_list',
          position: at(0, 180),
          config: {
            text: 'What can I help you with?',
            button: 'Choose a topic',
            rows: [
              { id: 'hours', title: 'Opening hours', section: 'Common questions', next: 'a_hours' },
              { id: 'pricing', title: 'Pricing', section: 'Common questions', next: 'a_pricing' },
              { id: 'refunds', title: 'Refund policy', section: 'Common questions', next: 'a_refunds' },
              { id: 'human', title: 'Talk to a person', section: 'Other', next: 'team' },
            ],
          },
        },
        {
          key: 'a_hours',
          type: 'end',
          position: at(-480, 460),
          config: { text: 'We’re open Monday to Saturday, 10am to 7pm.' },
        },
        {
          key: 'a_pricing',
          type: 'end',
          position: at(-160, 460),
          config: { text: 'Prices are on our price list. Ask me about any item and I’ll tell you.' },
        },
        {
          key: 'a_refunds',
          type: 'end',
          position: at(160, 460),
          config: { text: 'Refunds are accepted within 7 days of purchase. Reply with your order number.' },
        },
        {
          key: 'team',
          type: 'human_handoff',
          position: at(480, 460),
          config: { text: 'Okay, a person from our team will reply here.' },
        },
      ],
    },
  },
  {
    id: 'lead_capture',
    name: 'Lead capture',
    description: 'Ask for name, phone and email, save a lead, then hand over to your team.',
    triggerType: 'KEYWORD',
    triggerConfig: { keywords: ['quote', 'price', 'enquiry'], match: 'contains' },
    graph: {
      nodes: [
        { key: 'start', type: 'start', position: at(0, 0), config: { next: 'intro' } },
        {
          key: 'intro',
          type: 'send_message',
          position: at(0, 160),
          config: { text: 'Welcome! 👋 A few quick questions so we can help you faster.', next: 'ask_name' },
        },
        {
          key: 'ask_name',
          type: 'ask_question',
          position: at(0, 340),
          config: {
            text: 'What is your name?',
            saveAs: 'name',
            validation: 'any',
            retryText: 'Please type your name.',
            next: 'ask_phone',
          },
        },
        {
          key: 'ask_phone',
          type: 'ask_question',
          position: at(0, 520),
          config: {
            text: 'Thanks {{name}}! Your phone number?',
            saveAs: 'phone',
            validation: 'phone',
            retryText: 'Please send a valid phone number.',
            next: 'ask_email',
          },
        },
        {
          key: 'ask_email',
          type: 'ask_question',
          position: at(0, 700),
          config: {
            text: 'And your email address?',
            saveAs: 'email',
            validation: 'email',
            retryText: 'That doesn’t look like an email. Please try again.',
            next: 'lead',
          },
        },
        {
          key: 'lead',
          type: 'save_lead',
          position: at(0, 880),
          config: {
            nameVar: 'name',
            phoneVar: 'phone',
            emailVar: 'email',
            notes: 'From the lead capture flow',
            next: 'tag',
          },
        },
        {
          key: 'tag',
          type: 'tag_contact',
          position: at(0, 1040),
          config: { mode: 'add', tag: 'lead', next: 'bye' },
        },
        {
          key: 'bye',
          type: 'human_handoff',
          position: at(0, 1200),
          config: { text: 'Got it, {{name}}. Our team will contact you soon.' },
        },
      ],
    },
  },
  {
    id: 'appointment_request',
    name: 'Appointment request',
    description: 'Collect a preferred day and time slot.',
    triggerType: 'KEYWORD',
    triggerConfig: { keywords: ['appointment', 'book'], match: 'contains' },
    graph: {
      nodes: [
        { key: 'start', type: 'start', position: at(0, 0), config: { next: 'day' } },
        {
          key: 'day',
          type: 'ask_question',
          position: at(0, 180),
          config: {
            text: 'Which day suits you? (e.g. 12/12)',
            saveAs: 'day',
            validation: 'date',
            retryText: 'Please send a date like 12/12.',
            next: 'slot',
          },
        },
        {
          key: 'slot',
          type: 'send_buttons',
          position: at(0, 360),
          config: {
            text: 'Morning, afternoon or evening?',
            buttons: [
              { id: 'am', title: 'Morning', next: 'name' },
              { id: 'pm', title: 'Afternoon', next: 'name' },
              { id: 'eve', title: 'Evening', next: 'name' },
            ],
            saveAs: 'slot',
          },
        },
        {
          key: 'name',
          type: 'ask_question',
          position: at(0, 600),
          config: {
            text: 'Your name, please?',
            saveAs: 'name',
            validation: 'any',
            retryText: 'Please type your name.',
            next: 'lead',
          },
        },
        {
          key: 'lead',
          type: 'save_lead',
          position: at(0, 780),
          config: { nameVar: 'name', notes: 'Appointment: {{day}} {{slot}}', next: 'done' },
        },
        {
          key: 'done',
          type: 'end',
          position: at(0, 940),
          config: { text: 'Thanks {{name}}! We will confirm {{day}} ({{slot}}) shortly.' },
        },
      ],
    },
  },
];

export const BLANK_FLOW: FlowGraph = {
  nodes: [{ key: 'start', type: 'start', position: at(0, 0), config: { next: null } }],
};
