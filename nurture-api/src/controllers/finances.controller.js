const { z } = require('zod');
const { httpError } = require('../utils/httpErrors');
const schemas = require('../validators/finances.validators');
const validId = (id) =>
  /^[1-9]\d*$/.test(String(id)) && Number(id) <= 2147483647;
const parse = (schema, value) => {
  const result = schema.safeParse(value);
  if (!result.success)
    throw httpError(400, 'validation_error', result.error.issues[0].message);
  return result.data;
};
module.exports = (model) => {
  const run = (req, action, snapshot) =>
    model.run(req.params.circleId, req.user.id, action, snapshot);
  return {
    access(req, res, next) {
      if (!req.user)
        throw httpError(401, 'unauthorized', 'Authentication required.');
      if (!validId(req.params.circleId) || !validId(req.user.id))
        throw httpError(404, 'not_found', 'This family is unavailable.');
      next();
    },
    async summary(req, res) {
      const query = parse(schemas.querySchema, req.query);
      if (query.recipientId && !validId(query.recipientId))
        throw httpError(404, 'not_found', 'This person is unavailable.');
      res.json(await run(req, (scope) => scope.summary(query), true));
    },
    async create(req, res) {
      res
        .status(201)
        .json({
          budget: await run(req, (scope) =>
            scope.create(parse(schemas.createSchema, req.body)),
          ),
        });
    },
    async change(req, res) {
      if (!z.uuid().safeParse(req.params.budgetId).success)
        throw httpError(404, 'not_found', 'This budget is unavailable.');
      const remove = req.method === 'DELETE';
      const result = await run(req, (scope) =>
        scope.change(
          req.params.budgetId,
          parse(remove ? schemas.deleteSchema : schemas.updateSchema, req.body),
          remove,
        ),
      );
      if (remove) res.status(204).end();
      else res.json({ budget: result });
    },
  };
};
