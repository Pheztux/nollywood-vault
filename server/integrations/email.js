
function configured() {
  return Boolean(
    process.env.RESEND_API_KEY &&
    process.env.EMAIL_FROM
  );
}

async function sendEmail(to, subject, message) {
  if (!configured()) {
    return {
      ok: false,
      message: 'Email provider is not configured.'
    };
  }

  try {
    const response = await fetch(
      'https://api.resend.com/emails',
      {
        method: 'POST',
        headers: {
          Authorization:
            `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM,
          to: [to],
          subject,
          text: message
        }),
        signal: AbortSignal.timeout(10000)
      }
    );

    if (!response.ok) {
      console.warn('Email provider status:', response.status);

      return {
        ok: false,
        message: `Resend rejected the message (${response.status}). Check your sender domain and Resend logs.`
      };
    }

    return {
      ok: true,
      message: 'Email accepted by Resend.'
    };

  } catch {
    return {
      ok: false,
      message: 'Unable to connect to the email provider.'
    };
  }
}

function install(app, auth, owner) {
  let nextTest = 0;

  app.get(
    '/api/admin/integrations/email',
    auth,
    owner,
    (req, res) => {
      res.json({
        provider: 'Resend',
        configured: configured(),
        sender: process.env.EMAIL_FROM || '',
        testRecipient: req.user.email
      });
    }
  );

  app.post(
    '/api/admin/integrations/email/test',
    auth,
    owner,
    async (req, res) => {
      if (Date.now() < nextTest) {
        return res.status(429).json({
          error: 'Please allow 60 seconds between test emails.'
        });
      }

      nextTest = Date.now() + 60000;

      const result = await sendEmail(
        req.user.email,
        'NollyMovies email integration test',
        'Your NollyMovies email configuration has successfully connected to the email provider.'
      );

      res.status(result.ok ? 200 : 503).json(result);
    }
  );
}

module.exports = {
  configured,
  sendEmail,
  install
};
