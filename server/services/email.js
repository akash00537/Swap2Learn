const nodemailer = require('nodemailer');

const RESEND_EMAILS_URL = 'https://api.resend.com/emails';

function getEmailDeliveryConfig(env = process.env) {
  const resendFrom = env.EMAIL_FROM || env.SMTP_FROM;
  if (env.RESEND_API_KEY && resendFrom) {
    return { provider: 'resend', from: resendFrom };
  }

  const smtpConfigured = Boolean(
    env.SMTP_HOST
    && (env.SMTP_FROM || env.SMTP_USER)
    && (!env.SMTP_USER || env.SMTP_PASS)
  );
  if (smtpConfigured) {
    return { provider: 'smtp', from: env.SMTP_FROM || env.SMTP_USER };
  }

  return null;
}

async function sendVerificationEmail({ to, fullName, code }, env = process.env, fetchImpl = globalThis.fetch) {
  const config = getEmailDeliveryConfig(env);
  if (!config) {
    throw new Error('Email delivery is not configured');
  }

  const subject = 'Your Swap2Learn verification code';
  const text = `Hi ${fullName},\n\nYour Swap2Learn verification code is ${code}. It expires in 10 minutes.\n\nIf you did not request this, you can ignore this email.`;

  if (config.provider === 'resend') {
    const response = await fetchImpl(RESEND_EMAILS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: config.from,
        to: [to],
        subject,
        text
      }),
      signal: AbortSignal.timeout(10000)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(result.message || `Email provider rejected the request (HTTP ${response.status})`);
      error.code = result.name || 'EMAIL_PROVIDER_REJECTED';
      error.status = response.status;
      throw error;
    }
    return { provider: config.provider, messageId: result.id };
  }

  const options = {
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || 587),
    secure: env.SMTP_SECURE === 'true'
  };
  if (env.SMTP_USER) {
    options.auth = { user: env.SMTP_USER, pass: env.SMTP_PASS };
  }

  const result = await nodemailer.createTransport(options).sendMail({
    from: config.from,
    to,
    subject,
    text
  });
  return { provider: config.provider, messageId: result.messageId };
}

module.exports = { getEmailDeliveryConfig, sendVerificationEmail };
