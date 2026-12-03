const { z } = require('zod');
const argon = require('argon2');
const db = require('../config/db');
const User = require('../models/user.model');
const Circle = require('../models/circle.model');
const Recipient = require('../models/recipient.model');
const { registerSchema, loginSchema, profileSchema, emailSchema, passwordSchema } = require('../validators/auth.validators');
const { httpError } = require('../utils/httpErrors');
const { generateToken, hashToken } = require('../utils/tokens');
const logger = require('../utils/logger')
const { toCircleSummary: summarize } = require('../utils/serializers');
const mailer = require('../services/mailer');
const crypto = require('crypto');

// Checked against when the email doesn't exist, so unknown emails take as long as wrong passwords.
// Protect against timing attacks that could reveal whether an email is registered.
const DUMMY_HASH = argon.hash(crypto.randomBytes(32).toString('hex'));

const toUser = (u) => ({ id: String(u.id), name: u.username, email: u.email, phone: u.phone ?? null, timeZone: u.timezone ?? null });

const startSession = async (userId, conn) => {
  const token = generateToken();
  await User.createSession(userId, hashToken(token), conn);
  return token;
};

const toCircleSummary = async (c, userId) =>
  summarize(c, c.role, await Recipient.listByCircle(c.id, userId));

// GET /api/auth/me
exports.me = async (req, res, next) => {
  try {
    const circles = await Circle.findByOccupancy(req.user.id);
    res.json({ 
      user: toUser(req.user), 
      circles: await Promise.all(circles.map((c) => toCircleSummary(c, req.user.id)))
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/register
exports.register = async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);

    if (!parsed.success) {
      // logger.logError('zod issues:', parsed.error.issues);
      throw httpError(400, 'validation_error',
        'Enter your name, a valid email, and a password of 8 to 128 characters.');
    }
    const { email, name, password } = parsed.data;

    // Hash before the transaction so the slow work doesn't hold a database connection.
    const passwordHash = await argon.hash(password);
    const { user, token } = await db.transaction(async (tx) => {
      const user = await User.create({ email, username: name, passwordHash }, tx);
      const token = await startSession(user.id, tx);
      return { user, token };
    });

    res.status(201).json({
      token,
      user: toUser(user),
      circles: [],
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/login
exports.login = async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw httpError(400, 'validation_error', 'Email and password are required.');
    }
    const { email, password } = parsed.data;

    const row = await User.findByEmail(email);
    const passwordOk = await argon.verify(row?.password_hash ?? (await DUMMY_HASH), password);
    if (!row || !passwordOk) {
      // Use the dummy hash to prevent timing attacks
      throw httpError(401, 'invalid_credentials', 'Invalid email or password.');
    }

    const circles = await Circle.findByOccupancy(row.id);

    res.json({
      token: await startSession(row.id),
      user: toUser(row),
      circles: await Promise.all(circles.map((c) => toCircleSummary(c, row.id))),
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/logout
exports.logout = async (req, res, next) => {
  try {
    const [scheme, token] = req.headers.authorization?.split(' ') || [];
    if (scheme === 'Bearer' && token) await User.revokeSession(hashToken(token));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
};

// PATCH /api/users/me (mounted in users.routes.js)
exports.updateProfile = async (req, res, next) => {
  try {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      throw httpError(400, 'validation_error', 'Provide a valid name or phone number.');
    }

    const updated = await User.updateProfile(req.user.id, parsed.data);
    res.json({ user: toUser(updated) });  } catch (err) {
    next(err);
  }
};
// POST /api/auth/password/forgot
exports.forgotPassword = async (req, res, next) => {
  try {
    const parsed  = emailSchema.safeParse(req.body);
    if (!parsed.success) throw httpError(400, 'validation_error', 'Email is required.');

    const user = await User.findByEmail(parsed.data.email);
    if (user){
      const token = generateToken();
      await User.setResetToken(user.id, hashToken(token));
    

      const resetLink = `${process.env.APP_URL}/reset-password?token=${token}`;
      mailer.sendMail({
        to: user.email,
        subject: 'Nurture: Password Reset Request',
        text: `You requested a password reset. Click the link to reset your password: ${resetLink}`,
        html: `<p>You requested a password reset. This link expires in 1 hour. If you didn't request this, you can ignore this email.</p><a href="${resetLink}">${resetLink}</a>`,
      }).catch((err) => {
        logger.logError(err);
      });
    }
    res.status(202).json({ message: 'If that account exists, we sent a link to your email.' });
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/password/reset-password
exports.resetPassword = async (req, res, next) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) throw httpError(400, 'validation_error', 'Token and new password are required.');
    
    const tokenParsed = z.object({ token: z.string().min(20).max(200), password: z.string().min(8).max(128) }).safeParse({ token, password: newPassword });
    if (!tokenParsed.success) throw httpError(400, 'validation_error', 'Invalid token or password format.');

    const tokenHash = hashToken(token);
    
    const parsed = passwordSchema.safeParse({ password: newPassword });
    if (!parsed.success) {
      throw httpError(400, 'validation_error', 'Enter a password of 8 to 128 characters.');
    }

    const newPasswordHash = await argon.hash(newPassword);
    await db.transaction(async (tx) => {
      const row = await User.resetPassword(tokenHash, newPasswordHash);
      if (!row) throw httpError(400, 'invalid_token', 'Invalid or expired token.');
      await User.revokeAllSessions(row.id, tx);
    });

    res.json({ message: 'Password has been reset successfully.' });
  } catch (err) {
    next(err);
  }
};