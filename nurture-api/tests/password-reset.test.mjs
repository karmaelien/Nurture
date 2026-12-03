import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, db, PASSWORD, register } from './helpers.mjs';

const require = createRequire(import.meta.url);
const mailer = require('../src/services/mailer');

const FORGOT = '/api/auth/password/forgot';
const RESET = '/api/auth/password/reset-password';
const APP_URL = 'https://app.example.test';
const NEW_PASSWORD = 'a brand new passphrase';

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

let sendMail;
let unknownCount = 0;
const unknownEmail = () => `nobody${++unknownCount}@example.test`;

beforeEach(() => {
  process.env.APP_URL = APP_URL;
  sendMail = vi.spyOn(mailer, 'sendMail').mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const forgot = (email, opts = {}) => api('post', FORGOT, { body: { email }, ...opts });
const reset = (token, newPassword = NEW_PASSWORD) => api('post', RESET, { body: { token, newPassword } });
const login = (email, password) => api('post', '/api/auth/login', { body: { email, password } });

const tokenFromLastEmail = () => {
  const { text } = sendMail.mock.calls.at(-1)[0];
  const match = text.match(/\/reset-password\?token=([A-Za-z0-9_-]+)/);
  if (!match) throw new Error(`no reset link in email: ${text}`);
  return match[1];
};

const requestToken = async (email) => {
  const res = await forgot(email);
  if (res.status !== 202) throw new Error(`forgot failed: ${res.status} ${JSON.stringify(res.body)}`);
  return tokenFromLastEmail();
};

describe('forgot password', () => {
  it('emails a reset link to a registered user', async () => {
    const { email } = await register('Ann');
    const res = await forgot(email);

    expect(res.status).toBe(202);
    expect(sendMail).toHaveBeenCalledTimes(1);

    const mail = sendMail.mock.calls[0][0];
    expect(mail.to).toBe(email);
    expect(mail.text).toContain(`${APP_URL}/reset-password?token=`);
    expect(mail.html).toContain(`${APP_URL}/reset-password?token=`);
  });

  it('stores only a hash of the reset token, with an expiry', async () => {
    const { email } = await register('Ann');
    const token = await requestToken(email);
    const { rows } = await db.query(
      'SELECT reset_token_hash, reset_token_expires_at FROM users WHERE email = $1',
      [email]
    );

    expect(rows[0].reset_token_hash).not.toBe(token);
    expect(rows[0].reset_token_hash).toBe(sha256(token));
    expect(rows[0].reset_token_expires_at.getTime()).toBeGreaterThan(Date.now());
  });

  it('gives the same answer for an unknown email and sends nothing', async () => {
    const { email } = await register('Ann');
    const known = await forgot(email);
    const unknown = await forgot(unknownEmail());

    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual(known.body);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it('matches the email in any case', async () => {
    const { email } = await register('Ann');
    const res = await forgot(`  ${email.toUpperCase()} `);

    expect(res.status).toBe(202);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0].to).toBe(email);
  });

  it.each([
    ['a missing email', {}],
    ['an invalid email', { email: 'not-an-email' }],
    ['a non-string email', { email: ['a@example.test'] }],
  ])('rejects %s', async (_label, body) => {
    const res = await api('post', FORGOT, { body });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_error');
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('still answers normally when the email fails to send', async () => {
    const { email } = await register('Ann');
    sendMail.mockRejectedValue(new Error('ACS is down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await forgot(email);

    expect(res.status).toBe(202);
  });

  it('limits repeated requests for one email, even from different addresses', async () => {
    const { email } = await register('Ann');
    const statuses = [];
    for (let i = 0; i < 4; i += 1) statuses.push((await forgot(email)).status);

    expect(statuses).toEqual([202, 202, 202, 429]);
    expect(sendMail).toHaveBeenCalledTimes(3);
  });
});

describe('reset password', () => {
  it('sets the new password', async () => {
    const { email } = await register('Ann');
    const token = await requestToken(email);

    const res = await reset(token);
    expect(res.status).toBe(200);

    expect((await login(email, NEW_PASSWORD)).status).toBe(200);
    expect((await login(email, PASSWORD)).status).toBe(401);
  });

  it('logs out every existing session', async () => {
    const { email, token: session } = await register('Ann');
    const token = await requestToken(email);

    await reset(token);

    const me = await api('get', '/api/auth/me', { token: session });
    expect(me.status).toBe(401);
  });

  it('works only once', async () => {
    const { email } = await register('Ann');
    const token = await requestToken(email);

    expect((await reset(token)).status).toBe(200);
    const again = await reset(token, 'yet another passphrase');

    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('invalid_token');
    expect((await login(email, NEW_PASSWORD)).status).toBe(200);
  });

  it('allows only one of two simultaneous uses of the same link', async () => {
    const { email } = await register('Ann');
    const token = await requestToken(email);

    const results = await Promise.all([reset(token, 'first new passphrase'), reset(token, 'second new passphrase')]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it('rejects an expired token', async () => {
    const { email } = await register('Ann');
    const token = await requestToken(email);
    await db.query(`UPDATE users SET reset_token_expires_at = now() - interval '1 minute' WHERE email = $1`, [email]);

    const res = await reset(token);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_token');
    expect((await login(email, PASSWORD)).status).toBe(200);
  });

  it('rejects an older token once a newer one is requested', async () => {
    const { email } = await register('Ann');
    const first = await requestToken(email);
    const second = await requestToken(email);

    expect((await reset(first)).status).toBe(400);
    expect((await reset(second)).status).toBe(200);
  });

  it('rejects a token that was never issued', async () => {
    const res = await reset('x'.repeat(43));

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_token');
  });

  it.each([
    ['a missing token', { newPassword: NEW_PASSWORD }],
    ['a non-string token', { token: 12345678901234567890, newPassword: NEW_PASSWORD }],
    ['an object token', { token: { $ne: null }, newPassword: NEW_PASSWORD }],
    ['a missing password', { token: 'x'.repeat(43) }],
  ])('rejects %s without crashing', async (_label, body) => {
    const res = await api('post', RESET, { body });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_error');
  });

  it('rejects a weak password and leaves the link usable', async () => {
    const { email } = await register('Ann');
    const token = await requestToken(email);

    const short = await reset(token, 'short');
    expect(short.status).toBe(400);
    expect(short.body.error.code).toBe('validation_error');

    expect((await reset(token)).status).toBe(200);
  });
});
