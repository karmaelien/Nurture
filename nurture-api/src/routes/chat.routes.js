const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { z } = require('zod');
const documentModel = require('../models/document.model');
const { createChat } = require('../services/document-chat');
const { httpError } = require('../utils/httpErrors');
const { createEmbeddings } = require('../services/document-embeddings');

const bodySchema = z.object({
  question: z.string().trim().min(1).max(500),
  recipientId: z.string().regex(/^[1-9]\d*$/).nullable(),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().min(1).max(2000) }).strict()).max(10),
}).strict();

module.exports = function createChatRouter({ db = require('../config/db'), embeddings = createEmbeddings(), openai, timeoutMs = 25_000 } = {}) {
  const router = express.Router({ mergeParams: true });
  const model = documentModel(db);
  const chat = createChat({ client: openai });
  router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    if (!req.user) return next(httpError(401, 'unauthorized', 'Authentication required.'));
    next();
  });
  router.use(rateLimit({ windowMs: 60_000, limit: 10,
    keyGenerator: req => String(req.user.id),
    handler: (req, res, next) => next(httpError(429, 'rate_limited', 'Too many questions. Try again in one minute.')),
  }));
  router.post('/questions', async (req, res) => {
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) throw httpError(400, 'validation_error', 'Provide a question of 1–500 characters, a recipientId or null, and up to 10 history turns of 1–2000 characters.');
    const { question, recipientId, history } = parsed.data;
    const controller = new AbortController();
    const timeoutError = () => httpError(503, 'assistant_unavailable', 'The assistant took too long to answer. Try again.');
    const timer = setTimeout(() => controller.abort(timeoutError()), timeoutMs);
    const disconnect = () => { if (!res.writableEnded) controller.abort(timeoutError()); };
    res.on('close', disconnect);
    const { signal } = controller;
    let onAbort;
    const aborted = new Promise((_, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      const work = async () => {
        // Validate membership and the selected profile before spending provider tokens.
        const recipientName = await model.withCircle(req.params.circleId, req.user, async scope => {
          if (!recipientId) return null;
          return scope.recipient(recipientId);
        });
        signal.throwIfAborted();
        const retrievalQuestion = history.length
          ? history.map(turn => `${turn.role}: ${turn.text}`).join('\n') + '\nQuestion: ' + question
          : question;
        const [vector] = await embeddings.embed([retrievalQuestion], { signal });
        signal.throwIfAborted();
        const rows = await model.withCircle(req.params.circleId, req.user, scope => scope.searchChunks(vector, 6, recipientId));
        signal.throwIfAborted();
        if (!rows.length) return { text: "I couldn't find the answer in the documents.", sources: [] };
        const passages = rows.map((row, i) => ({ n: i + 1, ...row }));
        const answer = await chat.answer(question, passages, { signal, history, recipientName });
        const cited = new Set(answer.citations);
        const seen = new Set();
        const sources = passages.filter(p => cited.has(p.n)).flatMap(p => {
          const id = String(p.document_id);
          if (seen.has(id)) return [];
          seen.add(id);
          return [{ kind: 'document', id, label: `${p.title} · Page ${p.page_number}` }];
        });
        return { text: answer.text, sources };
      };
      const answer = await Promise.race([work(), aborted]);
      if (!res.destroyed) res.json({ answer });
    } catch (error) {
      if (res.destroyed) return;
      if (error.status && error.status < 500) throw error;
      throw signal.aborted ? signal.reason : httpError(503, 'assistant_unavailable', 'The assistant is unavailable. Please try again later.');
    } finally {
      clearTimeout(timer);
      res.off('close', disconnect);
      signal.removeEventListener('abort', onAbort);
    }
  });
  return router;
};
