const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const connectionString = process.env.FINANCE_TEST_DATABASE_URL;
test(
  'PostgreSQL finance access, budget concurrency, expense history, and live recalculation',
  {
    skip:
      !connectionString && 'Set a separate local FINANCE_TEST_DATABASE_URL.',
  },
  async () => {
    const url = new URL(connectionString);
    if (
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      !/test/i.test(url.pathname) ||
      connectionString === process.env.DATABASE_URL
    )
      throw Error('Use a separate local test database.');
    const { Pool } = require('pg'),
      express = require('express'),
      request = require('supertest');
    const schema = `finances_test_${process.pid}_${Date.now()}`,
      admin = new Pool({ connectionString }),
      db = new Pool({
        connectionString,
        options: `-c search_path=${schema},public`,
      });
    try {
      await admin.query(`CREATE SCHEMA ${schema}`);
      for (const name of [
        '1793158003573_init-schema.sql',
        '1794355200000_create-expenses.sql',
        '1795478400000_create-medications.sql',
        '1796256000000_financial-monitoring.sql',
        '1796342400000_finance-write-guards.sql',
      ])
        await db.query(
          fs
            .readFileSync(
              path.join(__dirname, '../../src/db/migrations', name),
              'utf8',
            )
            .split('-- Down Migration')[0],
        );
      const insert = async (sql, values = []) =>
        String((await db.query(sql + ' RETURNING id', values)).rows[0].id);
      const user = await insert(
        "INSERT INTO users(email,password_hash,username) VALUES('finance@test.invalid','unused','Member')",
      );
      const other = await insert(
        "INSERT INTO users(email,password_hash,username) VALUES('otherfinance@test.invalid','unused','Other')",
      );
      const circle = await insert(
        "INSERT INTO circles(name,created_by) VALUES('Finance',$1)",
        [user],
      );
      await db.query(
        "INSERT INTO circle_members(circle_id,user_id,role,display_name) VALUES($1,$2,'owner','Owner')",
        [circle, user],
      );
      const person = await insert(
        "INSERT INTO recipients(circle_id,name) VALUES($1,'Rose')",
        [circle],
      );
      const secondPerson = await insert(
        "INSERT INTO recipients(circle_id,name) VALUES($1,'Frank')",
        [circle],
      );
      const med = await insert(
        "INSERT INTO medications(circle_id,recipient_id,name,dosage,schedule) VALUES($1,$2,'Medicine','1 tablet','{}')",
        [circle, person],
      );
      const app = express();
      app.use(express.json());
      app.use((req, res, next) => {
        if (req.headers['x-test-user'])
          req.user = { id: req.headers['x-test-user'] };
        next();
      });
      app.use(
        '/api/circles/:circleId/expenses',
        require('../../src/routes/expenses.routes')({ db }),
      );
      app.use(
        '/api/circles/:circleId',
        require('../../src/routes/finances.routes')({ db }),
      );
      app.use(require('../../src/middleware/errorHandler'));
      const base = `/api/circles/${circle}`,
        auth = (req, id = user) => req.set('x-test-user', id);
      const body = {
        requestId: randomUUID(),
        title: 'Care budget',
        category: null,
        startsOn: '2025-01-01',
        endsOn: '2025-01-31',
        limitCents: 2000,
      };
      assert.equal(
        (await request(app).get(base + '/finances?asOf=2025-01-20')).status,
        401,
      );
      assert.equal(
        (await auth(request(app).post(base + '/budgets'), other).send(body))
          .status,
        404,
      );
      assert.equal(
        (
          await auth(request(app).post(base + '/budgets')).send({
            ...body,
            endsOn: '2024-01-01',
          })
        ).status,
        400,
      );
      const pair = await Promise.all([
        auth(request(app).post(base + '/budgets')).send(body),
        auth(request(app).post(base + '/budgets')).send(body),
      ]);
      assert.deepEqual(
        pair.map((x) => x.status),
        [201, 201],
      );
      const budget = pair[0].body.budget;
      assert.equal(pair[1].body.budget.id, budget.id);
      const updates = await Promise.all([
        auth(request(app).patch(base + '/budgets/' + budget.id)).send({
          ...body,
          requestId: undefined,
          version: 1,
          title: 'Updated',
        }),
        auth(request(app).patch(base + '/budgets/' + budget.id)).send({
          ...body,
          requestId: undefined,
          version: 1,
          title: 'Competing',
        }),
      ]);
      assert.deepEqual(updates.map((x) => x.status).sort(), [200, 409]);
      const expense = {
        recipientId: person,
        description: 'Refill',
        category: 'medication',
        currency: 'USD',
        incurredOn: '2025-01-01',
        amountCents: 1000,
        medicationId: med,
        refillSize: '30 tablets',
      };
      assert.equal(
        (
          await auth(request(app).post(base + '/expenses')).send({
            ...expense,
            recipientId: secondPerson,
          })
        ).status,
        404,
      );
      const first = await auth(request(app).post(base + '/expenses')).send(
        expense,
      );
      assert.equal(first.status, 201);
      const latest = await auth(request(app).post(base + '/expenses')).send({
        ...expense,
        amountCents: 2000,
        incurredOn: '2025-01-02',
      });
      assert.equal(latest.status, 201);
      let summary = await auth(
        request(app).get(base + '/finances?asOf=2025-01-20'),
      );
      assert.equal(summary.status, 200);
      assert.equal(summary.body.overruns[0].overCents, 1000);
      assert.equal(summary.body.increases[0].previousCostCents, 1000);
      // Commit another expense between the budget and expense reads. The whole
      // response must still describe the snapshot established at request start.
      let concurrentExpenseId;
      const snapshotModel = require('../../src/models/finances.model')({
        connect: async () => {
          const client = await db.connect();
          return {
            release: () => client.release(),
            query: async (...args) => {
              const result = await client.query(...args);
              if (!concurrentExpenseId && /FROM care_budgets/.test(args[0])) {
                const saved = await auth(
                  request(app).post(base + '/expenses'),
                ).send({ ...expense, amountCents: 7000 });
                assert.equal(saved.status, 201);
                concurrentExpenseId = saved.body.expense.id;
              }
              return result;
            },
          };
        },
      });
      const snapshot = await snapshotModel.run(
        circle,
        user,
        (scope) => scope.summary({ asOf: '2025-01-20' }),
        true,
      );
      assert.ok(concurrentExpenseId);
      assert.equal(snapshot.budgets[0].spentCents, 3000);
      assert.equal(
        (await auth(request(app).get(base + '/finances?asOf=2025-01-20'))).body
          .budgets[0].spentCents,
        10000,
      );
      await auth(request(app).delete(base + '/expenses/' + concurrentExpenseId))
        .send({ version: 1 })
        .expect(204);
      const filtered = await auth(
        request(app).get(
          base + `/finances?asOf=2025-01-20&recipientId=${secondPerson}`,
        ),
      );
      assert.equal(filtered.body.increases.length, 0);
      assert.equal(filtered.body.overruns.length, 1);
      assert.equal(
        (
          await auth(
            request(app).delete(base + '/expenses/' + latest.body.expense.id),
          ).send({ version: 1 })
        ).status,
        204,
      );
      summary = await auth(
        request(app).get(base + '/finances?asOf=2025-01-20'),
      );
      assert.equal(summary.body.increases.length, 0);
      assert.equal(summary.body.overruns.length, 0);
      assert.equal(
        (
          await auth(request(app).delete(base + '/budgets/' + budget.id)).send({
            version: 1,
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await auth(request(app).delete(base + '/budgets/' + budget.id)).send({
            version: 2,
          })
        ).status,
        204,
      );
      await auth(request(app).post(base + '/budgets'))
        .send(body)
        .expect(409);
      assert.equal(
        (await db.query('SELECT count(*)::int AS count FROM expenses')).rows[0]
          .count,
        1,
      );
    } finally {
      await db.end();
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await admin.end();
    }
  },
);
