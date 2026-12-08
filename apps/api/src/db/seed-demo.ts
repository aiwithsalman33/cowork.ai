/**
 * Seeds a realistic demo tenant for screenshots and manual testing (never run in production).
 *   npm run seed:demo -w @cowork/api
 * Sign in as demo@cowork.test / demo-pass-123. Re-running replaces the demo tenant.
 */
import { randomBytes } from 'node:crypto';
import { FLOW_TEMPLATES } from '@cowork/shared';
import { prisma } from './client.js';
import { hashPassword } from '../auth/password.js';
import { encryptJson } from '../lib/crypto.js';

export const DEMO_EMAIL = 'demo@cowork.test';
export const DEMO_PASSWORD = 'demo-pass-123';

const NAMES = [
  'Ravi Kumar',
  'Priya Sharma',
  'Ankit Verma',
  'Sneha Iyer',
  'Rahul Mehta',
  'Kavya Nair',
  'Arjun Singh',
  'Meera Pillai',
  'Vikram Rao',
  'Neha Gupta',
  'Rohan Das',
  'Isha Kapoor',
  'Karan Malhotra',
  'Pooja Joshi',
  'Aditya Bose',
  'Divya Menon',
  'Siddharth Jain',
  'Tanvi Shah',
  'Nikhil Reddy',
  'Aarti Patel',
  'Manish Yadav',
  'Shreya Ghosh',
  'Varun Chopra',
  'Ritika Sen',
  'Harsh Agarwal',
];
const QUESTIONS: [string, string][] = [
  [
    'Do you have eggless cakes?',
    'Yes! All our cakes can be made eggless. The eggless black forest is ₹650 for 500 g.',
  ],
  ['What time do you close today?', 'We are open until 9 pm today. Would you like to place an order?'],
  [
    'Can I order a birthday cake for Saturday?',
    'Of course. What flavour and size would you like? I can note your order.',
  ],
  ['Do you deliver to Koregaon Park?', 'Yes, we deliver across Pune. Delivery is free above ₹999.'],
  ['Price of chocolate truffle 1 kg?', 'The chocolate truffle is ₹1,299 for 1 kg.'],
  ['Is there parking near the shop?', 'Yes, there is free parking right in front of the bakery.'],
];

const day = 86_400_000;
const ago = (ms: number) => new Date(Date.now() - ms);

export async function seedDemo() {
  await prisma.user.deleteMany({ where: { email: DEMO_EMAIL } });
  const now = new Date();
  const skills = await prisma.skill.findMany({ where: { isPublic: true }, select: { id: true }, take: 5 });
  const user = await prisma.user.create({
    data: {
      email: DEMO_EMAIL,
      name: 'Asha Rao',
      passwordHash: await hashPassword(DEMO_PASSWORD),
      emailVerifiedAt: now,
      approvedAt: now,
      plan: 'GROWTH',
      currentPeriodEnd: new Date(now.getTime() + 25 * day),
      agent: {
        create: {
          businessName: 'Green Leaf Bakery',
          name: 'Leafy',
          customized: true,
          businessDetails:
            'Green Leaf Bakery, 12 MG Road, Pune. Open daily 9 am to 9 pm. Free delivery above ₹999.',
          productsServices:
            'Cakes, pastries, cookies and custom celebration cakes. Eggless options for everything.',
          commonQuestions: 'Q: Do you deliver?\nA: Yes, across Pune.\n\nQ: Payment?\nA: UPI, cards and cash.',
        },
      },
      userSkills: { create: skills.map((s) => ({ skillId: s.id, enabled: true })) },
    },
  });
  const u = user.id;
  const secret = () => randomBytes(12).toString('hex');
  const channels = await Promise.all([
    prisma.channel.create({
      data: {
        userId: u,
        type: 'TELEGRAM',
        name: '@greenleaf_bot',
        status: 'CONNECTED',
        webhookSecret: secret(),
        connectedAt: ago(20 * day),
        encryptedConfig: encryptJson({ botToken: '000000:demo' }),
      },
    }),
    prisma.channel.create({
      data: {
        userId: u,
        type: 'WHATSAPP_CLOUD',
        name: '+91 98765 43210',
        status: 'CONNECTED',
        webhookSecret: secret(),
        connectedAt: ago(12 * day),
      },
    }),
    prisma.channel.create({
      data: {
        userId: u,
        type: 'WHATSAPP_QR',
        name: 'Shop phone',
        status: 'DISCONNECTED',
        webhookSecret: secret(),
        lastError: 'Phone went offline',
      },
    }),
  ]);

  for (let i = 0; i < NAMES.length; i++) {
    const ch = channels[i % 2]!;
    const name = NAMES[i]!;
    const contact = await prisma.contact.create({
      data: {
        userId: u,
        channelType: ch.type,
        externalId:
          ch.type === 'TELEGRAM' ? String(700000 + i) : `9198${String(10000000 + i * 7919).slice(0, 8)}`,
        name,
        phone: `9198${String(10000000 + i * 7919).slice(0, 8)}`,
        messageCount: 4,
        summary:
          i % 3 === 0 ? `${name.split(' ')[0]} usually orders eggless cakes for family birthdays.` : '',
        profile: i % 3 === 0 ? { favourite: 'Chocolate truffle', area: 'Baner' } : {},
      },
    });
    const start = ago((i * 7 + 1) * 3_600_000);
    const convo = await prisma.conversation.create({
      data: { userId: u, channelId: ch.id, contactId: contact.id, lastMessageAt: start, messageCount: 4 },
    });
    const [q, a] = QUESTIONS[i % QUESTIONS.length] as [string, string];
    const msgs = [
      { direction: 'IN' as const, role: 'USER' as const, content: 'Hi!' },
      {
        direction: 'OUT' as const,
        role: 'ASSISTANT' as const,
        content: `Hello ${name.split(' ')[0]}! Welcome to Green Leaf Bakery. How can I help?`,
      },
      { direction: 'IN' as const, role: 'USER' as const, content: q },
      { direction: 'OUT' as const, role: 'ASSISTANT' as const, content: a },
    ];
    for (let k = 0; k < msgs.length; k++)
      await prisma.message.create({
        data: {
          userId: u,
          conversationId: convo.id,
          ...msgs[k]!,
          status: msgs[k]!.direction === 'IN' ? 'REPLIED' : 'SENT',
          tokensIn: msgs[k]!.role === 'ASSISTANT' ? 420 : 0,
          tokensOut: msgs[k]!.role === 'ASSISTANT' ? 60 : 0,
          createdAt: new Date(start.getTime() - (msgs.length - k) * 60_000),
        },
      });
    await prisma.conversation.update({
      where: { id: convo.id },
      data: { lastMessage: a.slice(0, 200), lastMessageDirection: 'OUT' },
    });
    if (i < 8)
      await prisma.lead.create({
        data: {
          userId: u,
          contactId: contact.id,
          name,
          phone: contact.phone,
          interest: i % 2 ? 'Birthday cake' : 'Bulk order',
          notes: 'Asked about eggless options',
          createdAt: ago(i * day),
        },
      });
    if (i < 6) {
      const startsAt = new Date(Date.now() + (i - 2) * day + 3_600_000 * (10 + i));
      await prisma.appointment.create({
        data: {
          userId: u,
          contactId: contact.id,
          customerName: name,
          customerPhone: contact.phone,
          title: i % 2 ? 'Cake tasting' : 'Custom cake consultation',
          startsAt,
          endsAt: new Date(startsAt.getTime() + 30 * 60_000),
          status: i === 0 ? 'CANCELLED' : 'CONFIRMED',
        },
      });
    }
  }

  for (const id of ['welcome_menu', 'lead_capture']) {
    const t = FLOW_TEMPLATES.find((x) => x.id === id)!;
    await prisma.flow.create({
      data: {
        userId: u,
        name: t.name,
        description: t.description,
        triggerType: t.triggerType,
        triggerConfig: t.triggerConfig as object,
        draft: t.graph as object,
        published: t.graph as object,
        publishedVersion: 1,
        publishedAt: ago(3 * day),
        status: 'PUBLISHED',
        enabled: id === 'welcome_menu',
      },
    });
  }

  for (const [name, text] of [
    [
      'Menu and prices.pdf',
      'MENU\n\nChocolate truffle 1 kg ₹1,299\nBlack forest 500 g ₹650\nRed velvet 1 kg ₹1,450',
    ],
    [
      'Delivery policy.docx',
      'DELIVERY\n\nWe deliver across Pune between 9 am and 9 pm. Free above ₹999. Same-day orders before 2 pm.',
    ],
  ] as const) {
    const doc = await prisma.knowledgeDocument.create({
      data: {
        userId: u,
        name,
        mimeType: name.endsWith('.pdf')
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        sizeBytes: 48_000,
        status: 'READY',
        pages: 2,
        charCount: text.length,
        chunkCount: 1,
      },
    });
    await prisma.knowledgeChunk.create({
      data: { userId: u, documentId: doc.id, ord: 0, heading: text.split('\n')[0]!, content: text },
    });
  }

  const src = await prisma.productSource.create({
    data: {
      userId: u,
      name: 'Cake catalogue',
      kind: 'PUBLIC_CSV',
      csvUrl: 'https://docs.google.com/spreadsheets/d/1DemoDemoDemoDemoDemoDemoDemo/export?format=csv',
      columnMap: { name: 'Product', price: 'Price', stock: 'Stock', category: 'Category' },
      status: 'READY',
      autoSync: false,
      rowCount: 6,
      lastSyncedAt: ago(20 * 60_000),
    },
  });
  const products: [string, number, number, string][] = [
    ['Chocolate truffle 1 kg', 1299, 8, 'Cakes'],
    ['Black forest 500 g', 650, 12, 'Cakes'],
    ['Red velvet 1 kg', 1450, 0, 'Cakes'],
    ['Blueberry cheesecake slice', 220, 20, 'Pastries'],
    ['Butter cookies 250 g', 180, 30, 'Cookies'],
    ['Almond biscotti 200 g', 240, 15, 'Cookies'],
  ];
  await prisma.productItem.createMany({
    data: products.map(([name, price, stock, category], i) => ({
      userId: u,
      sourceId: src.id,
      rowIndex: i + 2,
      name,
      price,
      currency: 'INR',
      stock,
      category,
      data: { Product: name, Price: `₹${price}`, Stock: String(stock), Category: category },
    })),
  });

  for (let i = 0; i < 12; i++)
    await prisma.eventLog.create({
      data: {
        userId: u,
        level: i % 5 === 0 ? 'WARN' : 'INFO',
        type: i % 5 === 0 ? 'reply.message_limit' : 'tool.capture_lead',
        message: i % 5 === 0 ? 'A customer reached the hourly reply limit' : 'Agent saved a lead',
        createdAt: ago(i * 5 * 3_600_000),
      },
    });
  return { email: DEMO_EMAIL, password: DEMO_PASSWORD, userId: u };
}

if (
  import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('seed-demo.ts')
) {
  seedDemo()
    .then((r) => {
      console.log(`demo tenant ready: ${r.email} / ${r.password}`);
      return prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error(err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
