const router = require('express').Router();
const authenticate = require('../middleware/authenticate');
const requirePermission = require('../middleware/requirePermission');
const circles = require('../controllers/circles.controller');
const members = require('../controllers/members.controller');
const invites = require('../controllers/invites.controller')
const recipients = require('../controllers/recipient.controller');

router.use(authenticate);
if (process.env.ENABLE_FINANCES_API === 'true' || process.env.ENABLE_EXPENSES_API === 'true') {
  router.use('/:circleId/expenses', require('./expenses.routes')());
}
if (process.env.ENABLE_FINANCES_API === 'true') {
  router.use('/:circleId', require('./finances.routes')());
}
router.use('/:circleId/documents', require('./documents.routes')());
if (process.env.ENABLE_ASSISTANCE_API === 'true') {
  router.use('/:circleId', require('./assistance.routes')());
}
if (process.env.ENABLE_TASKS_API === 'true') {
  router.use('/:circleId', require('./tasks.routes')());
}
if (process.env.ENABLE_APPOINTMENTS_API === 'true') {
  router.use('/:circleId/appointments', require('./appointments.routes')());
}
router.use('/:circleId/assistant', requirePermission('circle:view'), require('./chat.routes')());

// Keep the new PostgreSQL medication endpoints staged until the real API is enabled.
if (process.env.ENABLE_MEDICATIONS_API === 'true') {
  router.use('/:circleId', require('./medications.routes')());
}

router.post('/', circles.create);
router.get('/', circles.list);
router.get('/:circleId', requirePermission('circle:view'), circles.get);

router.get('/:circleId/members', requirePermission('members:view'), members.list);
router.delete('/:circleId/members/:userId', requirePermission('members:manage'), members.remove);

router.patch('/:circleId', requirePermission('circle:edit'), circles.update);

router.post('/:circleId/recipients', requirePermission('content:edit'), recipients.add);
router.put('/:circleId/recipients/:recipientId/relationship', requirePermission('circle:view'), recipients.updateRelationship);

router.post('/:circleId/invites', requirePermission('invites:manage'),invites.create)
router.patch('/:circleId/recipients/:recipientId', requirePermission('circle:view'), recipients.update)

module.exports = router;
