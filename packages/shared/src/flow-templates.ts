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
    description: 'Greets new customers with three buttons.',
    triggerType: 'FIRST_MESSAGE',
    triggerConfig: { keywords: [], match: 'exact' },
    graph: {
      nodes: [
        { key: 'start', type: 'start', position: at(0, 0), config: { next: 'menu' } },
        {
          key: 'menu',
          type: 'send_buttons',
          position: at(0, 140),
          config: {
            text: 'Hi! 👋 Welcome. What would you like to do?',
            buttons: [
              { id: 'prices', title: 'Prices', next: 'prices' },
              { id: 'hours', title: 'Opening hours', next: 'hours' },
              { id: 'talk', title: 'Talk to us', next: 'ai' },
            ],
            saveAs: 'choice',
          },
        },
        { key: 'prices', type: 'ai_agent', position: at(-300, 320), config: { note: 'Answer about prices' } },
        {
          key: 'hours',
          type: 'end',
          position: at(0, 320),
          config: { text: 'We are open Mon–Sat, 10am to 7pm.' },
        },
        { key: 'ai', type: 'ai_agent', position: at(300, 320), config: { note: '' } },
      ],
    },
  },
  {
    id: 'lead_capture',
    name: 'Lead capture',
    description: 'Asks for name and phone, then saves a lead.',
    triggerType: 'KEYWORD',
    triggerConfig: { keywords: ['quote', 'price', 'enquiry'], match: 'contains' },
    graph: {
      nodes: [
        { key: 'start', type: 'start', position: at(0, 0), config: { next: 'ask_name' } },
        {
          key: 'ask_name',
          type: 'ask_question',
          position: at(0, 140),
          config: {
            text: 'Happy to help! What is your name?',
            saveAs: 'name',
            validation: 'any',
            retryText: 'Please type your name.',
            next: 'ask_phone',
          },
        },
        {
          key: 'ask_phone',
          type: 'ask_question',
          position: at(0, 280),
          config: {
            text: 'Thanks {{name}}! Your phone number?',
            saveAs: 'phone',
            validation: 'phone',
            retryText: 'Please send a valid phone number.',
            next: 'lead',
          },
        },
        {
          key: 'lead',
          type: 'save_lead',
          position: at(0, 420),
          config: { nameVar: 'name', phoneVar: 'phone', notes: 'From lead capture flow', next: 'bye' },
        },
        {
          key: 'bye',
          type: 'end',
          position: at(0, 560),
          config: { text: 'Got it, {{name}}. We will call you soon.' },
        },
      ],
    },
  },
  {
    id: 'appointment_request',
    name: 'Appointment request',
    description: 'Collects a preferred day and time slot.',
    triggerType: 'KEYWORD',
    triggerConfig: { keywords: ['appointment', 'book'], match: 'contains' },
    graph: {
      nodes: [
        { key: 'start', type: 'start', position: at(0, 0), config: { next: 'day' } },
        {
          key: 'day',
          type: 'ask_question',
          position: at(0, 140),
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
          position: at(0, 280),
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
          position: at(0, 420),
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
          position: at(0, 560),
          config: { nameVar: 'name', notes: 'Appointment: {{day}} {{slot}}', next: 'done' },
        },
        {
          key: 'done',
          type: 'end',
          position: at(0, 700),
          config: { text: 'Thanks {{name}}! We will confirm {{day}} ({{slot}}) shortly.' },
        },
      ],
    },
  },
  {
    id: 'faq_menu',
    name: 'FAQ menu',
    description: 'A list of common questions with answers.',
    triggerType: 'KEYWORD',
    triggerConfig: { keywords: ['faq', 'help'], match: 'exact' },
    graph: {
      nodes: [
        { key: 'start', type: 'start', position: at(0, 0), config: { next: 'list' } },
        {
          key: 'list',
          type: 'send_list',
          position: at(0, 140),
          config: {
            text: 'Pick a question:',
            button: 'Questions',
            rows: [
              { id: 'delivery', title: 'Do you deliver?', next: 'a_delivery' },
              { id: 'payment', title: 'Payment options', next: 'a_payment' },
              { id: 'other', title: 'Something else', next: 'ai' },
            ],
          },
        },
        {
          key: 'a_delivery',
          type: 'end',
          position: at(-300, 320),
          config: { text: 'Yes, we deliver across the city.' },
        },
        {
          key: 'a_payment',
          type: 'end',
          position: at(0, 320),
          config: { text: 'We accept UPI, cards and cash.' },
        },
        { key: 'ai', type: 'ai_agent', position: at(300, 320), config: { note: '' } },
      ],
    },
  },
];

export const BLANK_FLOW: FlowGraph = {
  nodes: [{ key: 'start', type: 'start', position: at(0, 0), config: { next: null } }],
};
