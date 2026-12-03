const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { z } = require('zod');
const documentModel = require('../models/document.model');
const { createChat } = require('../services/document-chat');
const { httpError } = require('../utils/httpErrors');
const { createEmbeddings } = require('../services/document-embeddings');
const { ProcessingError } = require('../services/document-embeddings');

const bodySchema = z.object({ question: z.string().trim().min(1).max(1000) }).strict();

const parse = (schema, value) => {
  const result = schema.safeParse(value);
  if (!result.success) throw httpError(400, 'validation_error', 'Provide a question that has between 1 and 2000 characters.');
  return result.data;
};

module.exports = function createChatRouter({ db = require('../config/db'), embeddings = createEmbeddings(), openai } = {}) {
    const router = express.Router({ mergeParams: true });
    const model = documentModel(db);
    const chat = createChat({ client: openai });
    router.use(rateLimit({ windowMs: 60_000, max: 10, handler:(req, res, next) => next(httpError(429, 'rate_limited', 'Too many requests, please try again later.'))}));
    router.post('/', async (req, res) => {
        res.set('Cache-Control', 'private, no-store');
        const { question } = parse(bodySchema, req.body);
        const within = work => model.withCircle(req.params.circleId, req.user, work);
    
        const signal = AbortSignal.timeout(45_000);
        let vector;
        try{
            [vector] = await embeddings.embed([question], { signal });
        }catch(err){
            throw httpError(503, 'embedding_unavailable', 'Unable to generate embeddings for the question. Please try again later.');
        }
        
        const rows = await within(scope => scope.searchChunks(vector, 6));
        if (!rows.length){
             return res.json({ answer: "No documents found", citations: [] });
        }

        const passages = rows.map((row, i) => ({ n: i + 1, ...row }));
        let answer;
        try{
            answer = await chat.answer(question, passages, { signal });
            if (!answer) throw new ProcessingError(503, 'Failed to generate answer');
        }catch(err){
            throw httpError(503, 'chat_unavailable', 'Unable to generate an answer. Please try again later.');
        }
        const cited = new Set([...answer.matchAll(/\[(\d+)\]/g)].map(m => Number(m[1])));
        const citations = passages
        .filter(p => cited.has(p.n))
        .map(p => ({ n: p.n, documentId: String(p.document_id), title: p.title, pageNumber: p.page_number }));

        res.json({ answer, citations });
    });

    return router;
};