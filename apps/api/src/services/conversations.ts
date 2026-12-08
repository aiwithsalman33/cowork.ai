import { prisma } from '../db/client.js';

/**
 * Conversation.lastMessageDirection = OUT, written together with the outbound message (B1). Like the
 * old "newest message" lookup, an outbound message counts from the moment it exists, even while it
 * is being sent or if sending fails, and a customer message that arrives meanwhile stays newest.
 */
export function lastOut(conversationId: string) {
  return prisma.conversation.update({
    where: { id: conversationId },
    data: { lastMessageDirection: 'OUT' },
    select: { id: true },
  });
}
