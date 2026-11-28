-- Up Migration
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE care_documents
  ADD COLUMN processing_status text NOT NULL DEFAULT 'pending' CHECK (processing_status IN ('pending','processing','ready','failed')),
  ADD COLUMN processing_error text,
  ADD COLUMN processing_started_at timestamptz,
  ADD COLUMN processing_token uuid;

ALTER TABLE care_documents
  DROP CONSTRAINT care_documents_mime_type_check,
  ADD CONSTRAINT care_documents_mime_type_check CHECK (mime_type = 'application/pdf');

CREATE TABLE document_chunks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  document_id integer NOT NULL REFERENCES care_documents(id) ON DELETE CASCADE,
  chunk_index integer NOT NULL CHECK (chunk_index >= 0),
  page_number integer NOT NULL CHECK (page_number > 0),
  content text NOT NULL CHECK (length(content) BETWEEN 1 AND 1800),
  embedding vector(1536) NOT NULL,
  embedding_model text NOT NULL CHECK (embedding_model = 'text-embedding-3-small'),
  UNIQUE (document_id,chunk_index)
);
-- Retrieval and any additional vector indexes are left to the RAG implementation.

-- Down Migration
DROP TABLE document_chunks;
ALTER TABLE care_documents
  DROP COLUMN processing_token,
  DROP COLUMN processing_started_at,
  DROP COLUMN processing_error,
  DROP COLUMN processing_status;
ALTER TABLE care_documents
  DROP CONSTRAINT care_documents_mime_type_check,
  ADD CONSTRAINT care_documents_mime_type_check CHECK (mime_type IN ('application/pdf','image/jpeg','image/png'));
-- Keep the shared vector extension installed.
