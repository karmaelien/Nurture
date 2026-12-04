const logger = require('../utils/logger');

let client;
const getClient = () => {
  if (!client) {
    const { EmailClient } = require('@azure/communication-email');
    client = new EmailClient(process.env.ACS_CONNECTION_STRING);
  }
  return client;
};

exports.sendMail = async ({ to, subject, text, html }) => {
  if (process.env.MAIL_DRIVER !== 'acs') {
    if (process.env.NODE_ENV === 'production') throw new Error('MAIL_DRIVER must be "acs" in production');
    console.log(`[mail] to=${to} subject=${subject}\n${text}`);
    return;
  }
  const poller = await getClient().beginSend({
    senderAddress: process.env.MAIL_FROM,
    recipients: { to: [{ address: to }] },
    content: { subject, plainText: text, html },
  });
  const result = await poller.pollUntilDone();
  if (result.status !== 'Succeeded') logger.logError(new Error(`email ${result.id} ${result.status}`));
  return result;
};