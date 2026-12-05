const express = require('express');
module.exports = ({ db = require('../config/db') } = {}) => {
  const router = express.Router({ mergeParams: true });
  const actions = require('../controllers/finances.controller')(
    require('../models/finances.model')(db),
  );
  router.use(actions.access);
  router.get('/finances', actions.summary);
  router.post('/budgets', actions.create);
  router.patch('/budgets/:budgetId', actions.change);
  router.delete('/budgets/:budgetId', actions.change);
  return router;
};
