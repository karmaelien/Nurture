// Run: bash tests/chat/run-local.sh
const { before, after, beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('pg');
const express = require('express');
const request = require('supertest');
const pgvector = require('pgvector');
const createChatRouter = require('../../src/routes/chat.routes');
const { DIMENSIONS, MODEL } = require('../../src/services/document-embeddings');
const errorHandler = require('../../src/middleware/errorHandler');

const connectionString = process.env.CHAT_TEST_DATABASE_URL;
if (!connectionString) throw new Error('Use tests/chat/run-local.sh.');
const url = new URL(connectionString);
if (url.hostname !== '127.0.0.1' || url.pathname !== '/nurture_chat_test') throw new Error('Chat tests require a dedicated local test database.');
const pool = new Pool({ connectionString });
const db = { query: (...args) => pool.query(...args), async transaction(fn) {
  const tx = await pool.connect();
  try { await tx.query('BEGIN'); const value = await fn(tx); await tx.query('COMMIT'); return value; }
  catch (error) { await tx.query('ROLLBACK'); throw error; } finally { tx.release(); }
} };

const axis = i => Array.from({ length: DIMENSIONS }, (_, j) => (j === i ? 1 : 0));
const embeddings = { async embed(texts) { return texts.map(() => axis(0)); } };
let modelInputs;
const openai = { chat: { completions: { async create(body) {
  modelInputs.push(body.messages[1].content);
  return { choices: [{ message: { content: JSON.stringify({ text: 'Answer.', citations: [1] }) } }] };
} } } };

let app;
let owner, member, reader, outsider, circle, recipient, otherCircle, otherRecipient;
const insert = async (sql, params = []) => String((await db.query(sql + ' RETURNING id', params)).rows[0].id);

async function addDocument({ title, circleId = circle, recipientId = recipient, uploadedBy = owner, sharing = 'circle', status = 'ready', grants = [] }) {
  const bytes = Buffer.from('x');
  const id = await insert(`INSERT INTO care_documents(circle_id,recipient_id,title,category,file_name,mime_type,size_bytes,file_bytes,uploaded_by,sharing_mode,processing_status)
    VALUES ($1,$2,$3,'medical','doc.pdf','application/pdf',1,$4,$5,$6,$7)`, [circleId, recipientId, title, bytes, uploadedBy, sharing, status]);
  for (const user of grants) await db.query('INSERT INTO document_grants(circle_id,document_id,user_id) VALUES ($1,$2,$3)', [circleId, id, user]);
  return id;
}
async function addChunk(documentId, { content, page = 1, index = 0, vector = axis(0) }) {
  await db.query(`INSERT INTO document_chunks(document_id,chunk_index,page_number,content,embedding,embedding_model)
    VALUES ($1,$2,$3,$4,$5,$6)`, [documentId, index, page, content, pgvector.toSql(vector), MODEL]);
}

const ask = (user, circleId = circle) => request(app).post(`/api/circles/${circleId}/assistant/questions`)
  .set('x-test-user', user).send({ question: 'What dose of metformin?', recipientId: null, history: [] });
// The passage contents the model was shown for the last request, in order.
const shown = () => [...modelInputs.at(-1).matchAll(/<passage [^>]*>\n([\s\S]*?)\n<\/passage>/g)].map(m => m[1]);

before(async () => {
  const migrationDir = path.join(__dirname, '../../src/db/migrations');
  for (const file of (await fs.readdir(migrationDir)).filter(name => name.endsWith('.sql')).sort()) {
    const sql = await fs.readFile(path.join(migrationDir, file), 'utf8');
    await db.query(sql.split('-- Down Migration')[0].replace('-- Up Migration', ''));
  }
  const users = [];
  for (const name of ['owner', 'member', 'reader', 'outsider']) users.push(await insert('INSERT INTO users(email,password_hash,username) VALUES ($1,$2,$3)', [`${name}@test.invalid`, 'unused', name]));
  [owner, member, reader, outsider] = users;
  circle = await insert("INSERT INTO circles(name,created_by) VALUES ('Test',$1)", [owner]);
  for (const user of [owner, member, reader]) await db.query('INSERT INTO circle_members(circle_id,user_id,display_name,role) VALUES ($1,$2,$3,$4)', [circle, user, 'Test', user === owner ? 'owner' : 'member']);
  recipient = await insert("INSERT INTO recipients(circle_id,name) VALUES ($1,'Rose')", [circle]);
  otherCircle = await insert("INSERT INTO circles(name,created_by) VALUES ('Other',$1)", [outsider]);
  await db.query("INSERT INTO circle_members(circle_id,user_id,display_name,role) VALUES ($1,$2,'Test','owner')", [otherCircle, outsider]);
  otherRecipient = await insert("INSERT INTO recipients(circle_id,name) VALUES ($1,'Other')", [otherCircle]);
});
beforeEach(async () => {
  modelInputs = [];
  await db.query('DELETE FROM care_documents');
  app = express();
  app.use(express.json());
  app.use((req, res, next) => { if (req.headers['x-test-user']) req.user = { id: Number(req.headers['x-test-user']) }; next(); });
  app.use('/api/circles/:circleId/assistant', createChatRouter({ db, embeddings, openai }));
  app.use(errorHandler);
});
after(async () => { await pool.end(); });

test('returns circle-shared passages with citations that point at the document and page', async () => {
  const doc = await addDocument({ title: 'Discharge plan' });
  await addChunk(doc, { content: 'Metformin 500 mg twice daily.', page: 3 });
  const res = await ask(member).expect(200);
  assert.deepEqual(res.body.answer.sources, [{ kind: 'document', id: doc, label: 'Discharge plan · Page 3' }]);
  assert.deepEqual(shown(), ['Metformin 500 mg twice daily.']);
});

test('private documents reach only the uploader, granted members and owners', async () => {
  const shared = await addDocument({ title: 'Shared' });
  await addChunk(shared, { content: 'Shared passage' });
  const priv = await addDocument({ title: 'Private', uploadedBy: member, sharing: 'selected', grants: [reader] });
  await addChunk(priv, { content: 'Private passage' });
  const ownerOnly = await addDocument({ title: 'Owner only', uploadedBy: owner, sharing: 'selected' });
  await addChunk(ownerOnly, { content: 'Owner-only passage' });

  await ask(member).expect(200);
  assert.deepEqual(shown().sort(), ['Private passage', 'Shared passage']);
  await ask(reader).expect(200);
  assert.deepEqual(shown().sort(), ['Private passage', 'Shared passage']);
  await ask(owner).expect(200);
  assert.deepEqual(shown().sort(), ['Owner-only passage', 'Private passage', 'Shared passage']);
});

test('a member without access gets no trace of a private document, even when it is the only match', async () => {
  const priv = await addDocument({ title: 'Private', sharing: 'selected', grants: [reader] });
  await addChunk(priv, { content: 'Secret passage' });
  const res = await ask(member).expect(200);
  assert.deepEqual(res.body.answer.sources, []);
  assert.equal(modelInputs.length, 0, 'the model must not be called with nothing to show');
  assert.doesNotMatch(JSON.stringify(res.body), /Secret passage|Private/);
});

test('sharing changes apply to the next question without re-embedding', async () => {
  const priv = await addDocument({ title: 'Private', sharing: 'selected', grants: [reader] });
  await addChunk(priv, { content: 'Was shared' });
  await ask(reader).expect(200);
  assert.deepEqual(shown(), ['Was shared']);

  await db.query('DELETE FROM document_grants WHERE document_id=$1 AND user_id=$2', [priv, reader]);
  modelInputs = [];
  await ask(reader).expect(200);
  assert.equal(modelInputs.length, 0);
});

test('chunks from documents that are not ready are never retrieved', async () => {
  for (const status of ['pending', 'processing', 'failed']) {
    const doc = await addDocument({ title: status, status });
    await addChunk(doc, { content: `${status} passage` });
  }
  const res = await ask(member).expect(200);
  assert.deepEqual(res.body.answer.sources, []);
  assert.equal(modelInputs.length, 0);
});

test('chunks from other circles are never retrieved', async () => {
  const foreign = await addDocument({ title: 'Other circle', circleId: otherCircle, recipientId: otherRecipient, uploadedBy: outsider });
  await addChunk(foreign, { content: 'Other circle passage' });
  await ask(member).expect(200);
  assert.equal(modelInputs.length, 0);
});

test('non-members get 404 for a circle even if it has matching chunks', async () => {
  const doc = await addDocument({ title: 'Plan' });
  await addChunk(doc, { content: 'Passage' });
  const res = await ask(outsider).expect(404);
  assert.equal(res.body.error.code, 'not_found');
  assert.equal(modelInputs.length, 0);
});

test('a removed member loses access immediately', async () => {
  const doc = await addDocument({ title: 'Plan' });
  await addChunk(doc, { content: 'Passage' });
  await ask(reader).expect(200);
  await db.query('DELETE FROM circle_members WHERE circle_id=$1 AND user_id=$2', [circle, reader]);
  try {
    await ask(reader).expect(404);
  } finally {
    await db.query("INSERT INTO circle_members(circle_id,user_id,display_name,role) VALUES ($1,$2,'Test','member')", [circle, reader]);
  }
});

test('passages are ordered closest first and capped at 6', async () => {
  const doc = await addDocument({ title: 'Plan' });
  // Axis 0 matches the question exactly; axis 1 is unrelated.
  await addChunk(doc, { content: 'Far passage', index: 0, vector: axis(1) });
  for (let i = 1; i <= 7; i++) await addChunk(doc, { content: `Close passage ${i}`, index: i, page: i });
  await ask(member).expect(200);
  const passages = shown();
  assert.equal(passages.length, 6);
  assert.ok(passages.every(p => p.startsWith('Close passage')), 'the unrelated chunk must lose to closer ones');
});

test('deleting a document removes its chunks from future answers', async () => {
  const doc = await addDocument({ title: 'Plan' });
  await addChunk(doc, { content: 'Passage' });
  await db.query('DELETE FROM care_documents WHERE id=$1', [doc]);
  await ask(member).expect(200);
  assert.equal(modelInputs.length, 0);
});


test('accepts the frontend payload and rejects a subject from another circle', async () => {
  const doc = await addDocument({ title: 'Plan' });
  await addChunk(doc, { content: 'Rose takes metformin.' });
  await request(app).post(`/api/circles/${circle}/assistant/questions`)
    .set('x-test-user', member).send({ question: 'What medication?', recipientId: recipient, history: [] }).expect(200);
  assert.match(modelInputs.at(-1), /Subject: Rose/);
  modelInputs = [];
  await request(app).post(`/api/circles/${circle}/assistant/questions`)
    .set('x-test-user', member).send({ question: 'What medication?', recipientId: otherRecipient, history: [] }).expect(404);
  assert.equal(modelInputs.length, 0);
});

test('recipient selection filters before ranking and never falls back to another person', async () => {
  const frank = await insert("INSERT INTO recipients(circle_id,name) VALUES ($1,'Frank')", [circle]);
  try {
    const roseDoc = await addDocument({ title: 'Rose plan' });
    await addChunk(roseDoc, { content: 'Rose passage', vector: axis(1) });
    const frankDoc = await addDocument({ title: 'Frank plan', recipientId: frank });
    for (let i = 0; i < 7; i++) await addChunk(frankDoc, { content: 'Frank passage', index: i });
    const selected = () => request(app).post(`/api/circles/${circle}/assistant/questions`)
      .set('x-test-user', member).send({ question: 'What dose?', recipientId: recipient, history: [] });
    const res = await selected().expect(200);
    assert.deepEqual(shown(), ['Rose passage']);
    assert.deepEqual(res.body.answer.sources.map(s => s.id), [roseDoc]);
    await db.query('DELETE FROM care_documents WHERE id=$1', [roseDoc]);
    modelInputs = [];
    const empty = await selected().expect(200);
    assert.deepEqual(empty.body.answer.sources, []);
    assert.equal(modelInputs.length, 0);
    await ask(member).expect(200);
    assert.ok(shown().every(text => text === 'Frank passage'));
  } finally {
    await db.query('DELETE FROM recipients WHERE id=$1', [frank]);
  }
});
