const transaction = require('../utils/transaction');
const { httpError } = require('../utils/httpErrors');

const columns = `id::text,circle_id::text AS "circleId",title,category,
  to_char(starts_on,'YYYY-MM-DD') AS "startsOn",to_char(ends_on,'YYYY-MM-DD') AS "endsOn",
  limit_cents AS "limitCents",version`;
const missing = () =>
  httpError(404, 'not_found', 'This budget or family is unavailable.');
module.exports = (db) => ({
  run: (circleId, userId, action, snapshot = false) =>
    transaction(db, async (tx) => {
      if (snapshot)
        await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      const one = async (sql, params) => (await tx.query(sql, params)).rows[0];
      if (
        !(await one(
          'SELECT 1 FROM circle_members WHERE circle_id=$1 AND user_id=$2 FOR SHARE',
          [circleId, userId],
        ))
      )
        throw missing();
      return action({
        async summary({ asOf, recipientId }) {
          const { financialSummary } =
            await import('../../../shared/finance.mjs');
          if (
            recipientId &&
            !(await one(
              'SELECT 1 FROM recipients WHERE circle_id=$1 AND id=$2',
              [circleId, recipientId],
            ))
          )
            throw missing();
          const budgets = (
            await tx.query(
              `SELECT ${columns} FROM care_budgets WHERE circle_id=$1 ORDER BY ends_on DESC,id`,
              [circleId],
            )
          ).rows;
          const expenses = (
            await tx.query(
              `SELECT id::text,recipient_id::text AS "recipientId",category,amount_cents::text AS "amountCents",currency,
          to_char(incurred_on,'YYYY-MM-DD') AS "incurredOn",medication_id::text AS "medicationId",refill_size AS "refillSize",
          recorded_at AS "recordedAt" FROM expenses WHERE circle_id=$1 AND incurred_on <= $2`,
              [circleId, asOf],
            )
          ).rows.map((row) => ({
            ...row,
            amountCents: Number(row.amountCents),
            recordedAt: row.recordedAt.toISOString(),
          }));
          const medications = (
            await tx.query(
              'SELECT id::text,name,recipient_id::text AS "recipientId" FROM medications WHERE circle_id=$1',
              [circleId],
            )
          ).rows;
          return financialSummary(
            budgets,
            expenses,
            medications,
            asOf,
            recipientId,
          );
        },
        async create({ requestId, ...body }) {
          // Serialize creation retries with edit/deletion of this same budget.
          await tx.query(
            'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
            [requestId],
          );
          if (
            await one('SELECT 1 FROM retired_budget_ids WHERE id=$1', [
              requestId,
            ])
          )
            throw httpError(
              409,
              'edit_conflict',
              'This budget was deleted. Reopen the form to create a new budget.',
            );
          const result = await one(
            `INSERT INTO care_budgets(id,circle_id,title,category,starts_on,ends_on,limit_cents,created_by,request_body)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(id) DO NOTHING RETURNING ${columns}`,
            [
              requestId,
              circleId,
              body.title,
              body.category,
              body.startsOn,
              body.endsOn,
              body.limitCents,
              userId,
              body,
            ],
          );
          if (result) return result;
          const prior = await one(
            `SELECT ${columns},created_by::text AS author,request_body AS request FROM care_budgets WHERE id=$1 AND circle_id=$2`,
            [requestId, circleId],
          );
          if (
            !prior ||
            prior.author !== String(userId) ||
            Object.entries(body).some(
              ([key, value]) => prior.request[key] !== value,
            )
          )
            throw httpError(
              409,
              'edit_conflict',
              'This budget request was already used. Reopen the form.',
            );
          delete prior.author;
          delete prior.request;
          return prior;
        },
        async change(id, body, remove = false) {
          await tx.query(
            'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
            [id],
          );
          const current = await one(
            `SELECT ${columns} FROM care_budgets WHERE id=$1 AND circle_id=$2 FOR UPDATE`,
            [id, circleId],
          );
          if (!current) throw missing();
          if (body.version !== current.version)
            throw httpError(
              409,
              'edit_conflict',
              'This budget changed. Review the refreshed budget before trying again.',
            );
          if (remove) {
            await tx.query(
              'INSERT INTO retired_budget_ids(id,circle_id) VALUES($1,$2)',
              [id, circleId],
            );
            await tx.query(
              'DELETE FROM care_budgets WHERE id=$1 AND circle_id=$2',
              [id, circleId],
            );
            return;
          }
          return one(
            `UPDATE care_budgets SET title=$3,category=$4,starts_on=$5,ends_on=$6,limit_cents=$7,version=version+1
          WHERE id=$1 AND circle_id=$2 RETURNING ${columns}`,
            [
              id,
              circleId,
              body.title,
              body.category,
              body.startsOn,
              body.endsOn,
              body.limitCents,
            ],
          );
        },
      });
    }),
});
