import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { knowledgeDocPatchSchema, knowledgeSearchSchema, type KnowledgeDocumentDTO } from '@cowork/shared';
import type { KnowledgeDocument } from '@prisma/client';
import { authenticate, user } from '../plugins/auth.js';
import { parse } from '../lib/validate.js';
import { badRequest, HttpError, notFound, paymentRequired } from '../lib/errors.js';
import { isFlagEnabled } from '../services/flags.js';
import { plan } from '../services/plans.js';
import { detectKind, KNOWLEDGE_MAX_BYTES, MIME, searchKnowledge } from '../services/knowledge.js';
import { enqueueKnowledge } from '../queue/index.js';

const toDTO = (d: KnowledgeDocument): KnowledgeDocumentDTO => ({
  id: d.id,
  name: d.name,
  mimeType: d.mimeType,
  sizeBytes: d.sizeBytes,
  status: d.status,
  error: d.error,
  pages: d.pages,
  charCount: d.charCount,
  chunkCount: d.chunkCount,
  enabled: d.enabled,
  createdAt: d.createdAt.toISOString(),
});

export async function knowledgeRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', async (req) => {
    if (!(await isFlagEnabled('knowledge_docs', user(req).id)))
      throw new HttpError(404, 'Knowledge documents are not available yet', 'FEATURE_OFF');
  });
  await app.register(multipart, {
    limits: { fileSize: KNOWLEDGE_MAX_BYTES, files: 1, fields: 0, parts: 2 },
  });

  app.get('/knowledge/documents', async (req) => {
    const docs = await req.db.knowledgeDocument.findMany({ orderBy: { createdAt: 'desc' } });
    const limits = plan(user(req).plan).limits;
    const chars = docs.filter((d) => d.status === 'READY').reduce((n, d) => n + d.charCount, 0);
    return {
      documents: docs.map(toDTO),
      usage: {
        docs: { used: docs.length, limit: limits.knowledgeDocs },
        chars: { used: chars, limit: limits.knowledgeChars },
      },
    };
  });

  app.post('/knowledge/documents', async (req, reply) => {
    const u = user(req);
    // 20 uploads per hour per user (counted in the DB: the rate-limit hook runs before sign-in is known)
    const recent = await req.db.knowledgeDocument.count({
      where: { createdAt: { gt: new Date(Date.now() - 3_600_000) } },
    });
    if (recent >= 20) throw new HttpError(429, 'Too many uploads. Try again in an hour.', 'RATE_LIMITED');
    const count = await req.db.knowledgeDocument.count();
    const { knowledgeDocs } = plan(u.plan).limits;
    if (count >= knowledgeDocs)
      throw paymentRequired(`Your plan allows ${knowledgeDocs} documents. Delete one or upgrade.`);

    const file = await req.file().catch(() => undefined);
    if (!file) throw badRequest('Attach one file');
    let buf: Buffer;
    try {
      buf = await file.toBuffer();
    } catch {
      throw new HttpError(413, 'File is larger than 10 MB', 'FILE_TOO_LARGE');
    }
    if (file.file.truncated) throw new HttpError(413, 'File is larger than 10 MB', 'FILE_TOO_LARGE');
    if (!buf.length) throw badRequest('The file is empty');
    const name = (file.filename || 'document').slice(0, 200);
    const kind = detectKind(buf, name);
    if (kind === 'doc')
      throw new HttpError(
        422,
        'Old .doc files are not supported. Save it as .docx or PDF and try again.',
        'UNSUPPORTED_TYPE',
      );
    if (!kind) throw new HttpError(422, 'Upload a PDF, DOCX, TXT or MD file.', 'UNSUPPORTED_TYPE');

    const doc = await req.db.knowledgeDocument.create({
      data: { userId: u.id, name, mimeType: MIME[kind], sizeBytes: buf.length },
    });
    const tempPath = join(tmpdir(), `kdoc-${randomUUID()}`);
    await writeFile(tempPath, buf, { mode: 0o600 });
    await enqueueKnowledge(doc.id, tempPath, kind);
    const fresh = await req.db.knowledgeDocument.findUniqueOrThrow({ where: { id: doc.id } });
    reply.code(202);
    return { document: toDTO(fresh) };
  });

  app.patch('/knowledge/documents/:id', async (req) => {
    const { id } = req.params as { id: string };
    const input = parse(knowledgeDocPatchSchema, req.body);
    const existing = await req.db.knowledgeDocument.findFirst({ where: { id } });
    if (!existing) throw notFound('Document not found');
    const doc = await req.db.knowledgeDocument.update({ where: { id }, data: input });
    return { document: toDTO(doc) };
  });

  app.delete('/knowledge/documents/:id', async (req) => {
    const { id } = req.params as { id: string };
    const res = await req.db.knowledgeDocument.deleteMany({ where: { id } });
    if (!res.count) throw notFound('Document not found');
    return { ok: true };
  });

  app.get('/knowledge/documents/:id/preview', async (req) => {
    const { id } = req.params as { id: string };
    const doc = await req.db.knowledgeDocument.findFirst({ where: { id } });
    if (!doc) throw notFound('Document not found');
    const chunks = await req.db.knowledgeChunk.findMany({
      where: { documentId: id },
      orderBy: { ord: 'asc' },
      take: 20,
      select: { ord: true, heading: true, content: true },
    });
    return { document: toDTO(doc), chunks };
  });

  app.post('/knowledge/search', async (req) => {
    const { query } = parse(knowledgeSearchSchema, req.body);
    return { results: await searchKnowledge(user(req).id, query, 5) };
  });
}
