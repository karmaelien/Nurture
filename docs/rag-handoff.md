# RAG handoff

PDF ingestion and document chat are implemented. This document describes the storage boundary and the retrieval flow.

Retrieval uses `document_chunks`:

| Column | Purpose |
| --- | --- |
| `document_id` | Join to the parent document and its current permissions |
| `content` | Extracted passage text |
| `embedding` | 1,536-dimensional vector |
| `embedding_model` | `text-embedding-3-small`; question embeddings must match |
| `page_number` | 1-based PDF page for citations |
| `chunk_index` | 0-based passage order within the document |

Only retrieve chunks whose parent document has `processing_status = 'ready'`.
Retrieval enforces current circle membership and document sharing before returning passages. The user comes from the authenticated session, not a client-supplied ID. These checks remain dynamic so sharing changes do
not require re-embedding. Metadata edits preserve chunks; deletion cascades to them.

See [Documents](documents.md) for ingestion behavior, setup, processing limits and verification.

## Chat execution

`POST /api/circles/:circleId/assistant/questions` accepts `{ question, recipientId, history }` and returns `{ answer: { text, sources } }`. See the [API contract](api-contract.md#assistant) for limits and errors.

1. `routes/chat.routes.js` validates the request, membership, and selected recipient.
2. `document-embeddings.js` embeds the question and supplied conversation context using the same embedding model as ingestion.
3. `document.model.js` retrieves up to six ready, visible chunks using vector distance. A supplied recipient ID filters documents before ranking; null searches across the circle.
4. `document-chat.js` calls OpenAI (`gpt-4o-mini` by default; override with `OPENAI_CHAT_MODEL`) with the passages, subject, and history. History supplies context, not evidence.
5. The route maps valid passage references to document sources and returns plain answer text. No matching chunks returns a normal answer with no sources and skips generation.

The backend deadline is 25 seconds; the client timeout is 30 seconds. Requests are limited to ten per user per minute per server process. Chat history is held in frontend memory, separately by circle; New chat clears that circle's conversation and draft, cancels its pending request, and preserves the selected person. The server stores no conversation.
