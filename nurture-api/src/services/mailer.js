const { EmailClient } = require('@azure/communication-email');

const client = new EmailClient(process.env.ACS_CONNECTION_STRING);

exports.sendMail = async ({ to, subject, text, html }) => {
  const poller = await client.beginSend({
    senderAddress: process.env.MAIL_FROM,
    recipients: { to: [{ address: to }] },
    content: { subject, plainText: text, html },
  });
  return poller.pollUntilDone();
};