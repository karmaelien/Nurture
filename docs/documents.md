# Documents

`/app/documents` uses layout C: a list beside file preview, metadata and sharing details.
The panels stack on smaller screens. Circle selection follows the Dashboard and Expenses
URL parameter. Shared navigation lives in `AppHeader`, rendered once by `AppLayout`.

The page supports title/filename search, recipient/category filters, PDF/JPEG/PNG uploads
in the shared filter/add toolbar. Upload, edit, and delete use centered popups with
Close/Escape/click-away dismissal while idle and dismissal blocked during a save.
The list remains beside the preview/details panel and has capped scrolling. Shared
page headers, controls, and cards follow the [page design](medications.md#shared-page-design).

Uploads remain limited to PDF/JPEG/PNG files up to 10 MiB. File viewing/downloading,
metadata and sharing edits, and confirmed deletion retain their existing behavior.
Only uploaders and current owners receive editing controls; other authorized members
receive read-only controls. Sharing may include everyone or selected circle members.
The uploader and owners always have access. Restricted documents are omitted from lists
for other members, and the mock independently checks authorization on file and mutation requests.

Images are stored and previewed without extraction or embeddings; their processing status
is `not_applicable`. PDFs show processing status and retry controls. Metadata edits use
optimistic version checks to prevent stale permission changes.

Edit document also allows changing the care profile within the same family. Only
uploaders and current owners may reassign a document. Its ID, original bytes,
upload details, sharing permissions, processing status, and existing chunks are
retained. The recipient change and version increment are saved together; stale
edits return 409 and profiles outside the family return 404. The existing list
filters remain selected, so a reassigned document may leave the current view.
Chatbot retrieval joins the current document profile, so new searches immediately
use the new assignment without reprocessing or another embedding API call.
Reassignment does not rewrite names or other content inside the uploaded file.
Editors retain their initial document snapshot and send sharing only when the
user changes it. A profile-only or metadata-only save cannot restore old grants
after a family member is removed and later rejoins.

## Storage and processing

PostgreSQL stores original bytes in `care_documents.file_bytes` (`BYTEA`). The
`document_chunks` table stores extracted text, page number, chunk order, model name and
`vector(1536)` embedding. Document/recipient/circle deletion cascades to chunks.
No filesystem storage or separate vector database is needed.

The upload request saves the original and metadata in a transaction, then calls the
indexing service directly. There is no worker or queue. External API calls happen outside
database transactions. The document remains viewable/downloadable if processing fails.

- Extraction: `pdf-parse`, one page at a time, retaining page numbers. No OCR.
- Chunking: `@langchain/textsplitters`, 1,800 characters with 200-character overlap,
  within each page (never mixing citation pages).
- Embeddings: OpenAI `text-embedding-3-small`, explicitly 1,536 dimensions, batches of 16.
- Limits: 100 pages, 200,000 extracted characters, 200 chunks, 60-second processing
  deadline; provider calls time out at 20 seconds with no hidden SDK retries.
- Status: `pending`, `processing`, `ready`, `failed`, plus a safe error code;
  images use `not_applicable` and cannot be sent to the processing endpoint.
- Chunks publish atomically. Retries replace chunks instead of appending duplicates.
  Managers can use **Reprocess PDF** on ready PDFs to regenerate embeddings and replace
  their chunks. Reprocessing makes another embedding API call.
- A database claim rejects overlapping attempts. After two minutes an abandoned claim
  becomes retryable; attempt tokens stop older work from overwriting a newer attempt.
- Title/category/sharing/care-profile edits never re-embed or change processing status. Processing
  does not increment the metadata-edit version.

Malformed/encrypted PDFs or PDFs without selectable text are saved but marked failed.
Blank and image-only pages in otherwise text-based PDFs are skipped. A PDF signature
check is not a full parser or malware scan; actual parsing happens during indexing.

## Setup

1. Use Node.js 24 and PostgreSQL 16+ with `citext` and `vector` installed. On Azure
   Database for PostgreSQL Flexible Server, allowlist `vector` in `azure.extensions`
   before applying the migration. See [Azure pgvector setup](https://learn.microsoft.com/en-us/azure/postgresql/extensions/how-to-use-pgvector).
2. Run `npm ci` in `nurture-api` and configure `.env` using `.env.example`. Set
   `OPENAI_API_KEY` on the backend only; never put it in a `VITE_` variable. Extracted
   document text is sent to OpenAI for embeddings. Use sample documents for testing.
3. Apply migrations with `npm run migrate:up`. The new
   `1795900000000_document-ingestion.sql` migration upgrades existing databases and
   also runs on fresh installations. Existing PDFs start pending and can be processed
   manually. This migration also supports the `not_applicable` status for JPEG/PNG uploads.
4. Run `npm run dev`. The document router is mounted in `src/routes/circles.routes.js` behind `authenticate`.
   No second process is needed.
5. For local frontend integration, set `VITE_USE_MOCKS=false` in `client/.env.local`
   and restart Vite. The default frontend still uses browser mocks; switching this flag
   also requires the other pages' real APIs to be available.

Missing API credentials do not prevent uploads or previews, but indexing reports
`embedding_not_configured`. Configure the key, then
use **Retry processing**. Set the hosting/proxy request timeout above the processing
budget. If a response times out, refresh the document list before uploading again.
Long PDF parsing can still use API CPU; moving this service into a worker is a future
scaling option. No deployed database or hosting settings were changed by this task.

See [RAG handoff](rag-handoff.md) for the stored chunk schema and retrieval requirements for teammates.

## Browser mocks

Mock metadata and files live in memory and reset on reload. Processing is simulated as
ready; no embeddings are generated. The page
labels this demo behavior. No mock request calls OpenAI. Original file previews still
use temporary object URLs; preview caching behavior is unchanged.

## Verification

```sh
npm test --prefix client -- src/features/documents
npm run build --prefix client
npm run lint --prefix client
bash nurture-api/tests/documents/run-local.sh
```

The document runner creates a temporary PostgreSQL database on port 55440, applies the
migrations and deletes it on exit. It never touches your persistent database. Put the
PostgreSQL 16+ tools with pgvector on PATH first; for Postgres.app on this Mac:

```sh
PATH="/Applications/Postgres.app/Contents/Versions/16/bin:$PATH" bash nurture-api/tests/documents/run-local.sh
```

Tests use real PDF extraction and PostgreSQL vector storage with controlled embedding
vectors. They do not call OpenAI or incur charges. They cover page metadata, permissions,
stale edits, failed processing, retries, overlapping attempts, deletion during indexing,
limits and frontend status/retry behavior. The shared Vitest suite additionally checks
the mounted router with real session authentication.

## Shared controls and save feedback

Care profile uses the shared Everyone/single-person selection across Home and the feature pages. Clear filters resets person, search, and category. Uploads and edits preserve those filters and show a workspace notice even when an edited title no longer matches the search. The preview uses the shared inline loading/error/Try again controls. Delete document and Cancel use the shared confirmation shell; duplicate requests and every dismissal path are blocked while a write is pending.
