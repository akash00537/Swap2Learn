const assert = require('node:assert/strict');
const test = require('node:test');
const { getEmailDeliveryConfig, sendVerificationEmail } = require('./email');

test('prefers Resend when its API key and sender are configured', () => {
  const config = getEmailDeliveryConfig({
    RESEND_API_KEY: 'test-key',
    EMAIL_FROM: 'Swap2Learn <verify@example.com>',
    SMTP_HOST: 'smtp.example.com',
    SMTP_USER: 'smtp-user',
    SMTP_PASS: 'smtp-pass'
  });

  assert.deepEqual(config, {
    provider: 'resend',
    from: 'Swap2Learn <verify@example.com>'
  });
});

test('uses SMTP only when its required settings are present', () => {
  assert.deepEqual(
    getEmailDeliveryConfig({
      SMTP_HOST: 'smtp.example.com',
      SMTP_USER: 'smtp-user',
      SMTP_PASS: 'smtp-pass',
      SMTP_FROM: 'Swap2Learn <verify@example.com>'
    }),
    { provider: 'smtp', from: 'Swap2Learn <verify@example.com>' }
  );
  assert.equal(getEmailDeliveryConfig({ SMTP_HOST: 'smtp.example.com' }), null);
});

test('sends verification email through the Resend HTTPS API', async () => {
  let requestUrl;
  let requestOptions;
  const result = await sendVerificationEmail(
    { to: 'learner@example.com', fullName: 'Learner', code: '123456' },
    {
      RESEND_API_KEY: 'test-key',
      EMAIL_FROM: 'Swap2Learn <verify@example.com>'
    },
    async (url, options) => {
      requestUrl = url;
      requestOptions = options;
      return { ok: true, status: 200, json: async () => ({ id: 'email-id' }) };
    }
  );

  assert.equal(requestUrl, 'https://api.resend.com/emails');
  assert.equal(requestOptions.headers.Authorization, 'Bearer test-key');
  assert.deepEqual(JSON.parse(requestOptions.body), {
    from: 'Swap2Learn <verify@example.com>',
    to: ['learner@example.com'],
    subject: 'Your Swap2Learn verification code',
    text: 'Hi Learner,\n\nYour Swap2Learn verification code is 123456. It expires in 10 minutes.\n\nIf you did not request this, you can ignore this email.'
  });
  assert.deepEqual(result, { provider: 'resend', messageId: 'email-id' });
});

test('surfaces provider rejection details to server-side handling', async () => {
  await assert.rejects(
    sendVerificationEmail(
      { to: 'learner@example.com', fullName: 'Learner', code: '123456' },
      {
        RESEND_API_KEY: 'test-key',
        EMAIL_FROM: 'Swap2Learn <verify@example.com>'
      },
      async () => ({
        ok: false,
        status: 403,
        json: async () => ({ name: 'validation_error', message: 'Sender domain is not verified' })
      })
    ),
    (error) => error.status === 403
      && error.code === 'validation_error'
      && error.message === 'Sender domain is not verified'
  );
});
