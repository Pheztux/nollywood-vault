
const { randomBytes, createHmac } = require('crypto');

const CUSTOMER = 'customer@nollymovies.com.ng';
const PARTNER = 'partner@nollymovies.com.ng';

const TOPICS = {
  general: 'General enquiry',
  technical: 'Technical support',
  account: 'Account and login',
  advertising: 'Advertising enquiry',
  partnership: 'Business partnership',
  distribution: 'Film distribution',
  copyright: 'Copyright and takedown',
  privacy: 'Privacy and data request',
  feedback: 'Feedback and complaints',
  movie: 'Movie enquiry'
};

const HOSTS = [
  'nollymovies.com.ng',
  'www.nollymovies.com.ng',
  'nollywood-vault-client.vercel.app'
];

const rateSecret = randomBytes(32);
const attempts = new Map();

let windowStart = Date.now();
let currentDay = '';
let dailyCount = 0;

function limited(ip) {
  const now = Date.now();

  if (now - windowStart >= 900000) {
    attempts.clear();
    windowStart = now;
  }

  const key = createHmac('sha256',rateSecret)
    .update(String(ip || 'unknown'))
    .digest('hex');

  const count = attempts.get(key) || 0;

  if (count >= 5) return true;

  if (attempts.size >= 10000 && !attempts.has(key)) {
    return true;
  }

  attempts.set(key,count+1);
  return false;
}

function clean(value,max) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0,max);
}

function emailValid(value) {
  return value.length <= 254 &&
    /^[^\s@<>;,]+@[^\s@<>;,]+\.[^\s@<>;,]+$/.test(value);
}

module.exports = function installContact(app) {

  app.post('/api/contact', async (req,res) => {
    res.setHeader('Cache-Control','no-store');

    try {
      const origin = req.get('origin');

      if (!HOSTS.some(host =>
        origin === `https://${host}`
      )) {
        return res.status(403).json({
          error:'Invalid website origin.'
        });
      }

      if (
        !process.env.TURNSTILE_SECRET_KEY ||
        !process.env.RESEND_API_KEY ||
        !process.env.EMAIL_FROM
      ) {
        return res.status(503).json({
          error:'Contact service is temporarily unavailable.'
        });
      }

      if (limited(req.ip)) {
        return res.status(429).json({
          error:'Too many attempts. Please try again in 15 minutes.'
        });
      }

      const body = req.body || {};

      const name = clean(body.name,100);
      const email = clean(body.email,255);
      const subject = clean(body.subject,150);
      const message = clean(body.message,5000);
      const topic = clean(body.topic,30);
      const movieUrl = clean(body.movieUrl,1000);
      const token = clean(body.captchaToken,2048);

      if (body.website) {
        return res.status(400).json({
          error:'Invalid submission.'
        });
      }

      if (
        name.length < 2 ||
        !emailValid(email) ||
        subject.length < 3 ||
        message.length < 10 ||
        !Object.hasOwn(TOPICS,topic) ||
        /[\r\n]/.test(name) ||
        /[\r\n]/.test(email) ||
        /[\r\n]/.test(subject) ||
        !token
      ) {
        return res.status(400).json({
          error:'Please complete all required fields correctly.'
        });
      }

      if (movieUrl) {
        try {
          const url = new URL(movieUrl);

          if (!['https:','http:'].includes(url.protocol)) {
            throw new Error('Invalid URL');
          }
        } catch {
          return res.status(400).json({
            error:'Please enter a valid movie or page URL.'
          });
        }
      }

      const verification = await fetch(
        'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        {
          method:'POST',
          body:new URLSearchParams({
            secret:process.env.TURNSTILE_SECRET_KEY,
            response:token
          }),
          signal:AbortSignal.timeout(10000)
        }
      );

      const captcha = await verification.json();

      if (
        !verification.ok ||
        !captcha.success ||
        !HOSTS.includes(captcha.hostname) ||
        captcha.action !== 'contact_form'
      ) {
        return res.status(403).json({
          error:'Security verification failed. Please retry.'
        });
      }

      const day = new Date().toISOString().slice(0,10);

      if (day !== currentDay) {
        currentDay = day;
        dailyCount = 0;
      }

      if (dailyCount >= 30) {
        return res.status(429).json({
          error:'The contact form is temporarily at capacity. Please email us directly.'
        });
      }

      dailyCount++;

      const recipient = [
        'advertising',
        'partnership',
        'distribution'
      ].includes(topic)
        ? process.env.CONTACT_PARTNER_TO || PARTNER
        : process.env.CONTACT_CUSTOMER_TO || CUSTOMER;

      const reference =
        'NM-' + randomBytes(6).toString('hex').toUpperCase();

      const content = [
        'New NollyMovies website enquiry',
        '',
        `Reference: ${reference}`,
        `Category: ${TOPICS[topic]}`,
        `Name: ${name}`,
        `Email: ${email}`,
        `Subject: ${subject}`,
        `Related URL: ${movieUrl || 'Not provided'}`,
        '',
        'Message:',
        message
      ].join('\n');

      const response = await fetch(
        'https://api.resend.com/emails',
        {
          method:'POST',
          headers:{
            Authorization:`Bearer ${process.env.RESEND_API_KEY}`,
            'Content-Type':'application/json',
            'Idempotency-Key':reference
          },
          body:JSON.stringify({
            from:process.env.EMAIL_FROM,
            to:[recipient],
            reply_to:email,
            subject:`[NollyMovies] ${TOPICS[topic]}: ${subject}`,
            text:content
          }),
          signal:AbortSignal.timeout(15000)
        }
      );

      if (!response.ok) {
        console.warn(
          'Contact email rejected:',
          response.status
        );

        return res.status(502).json({
          error:'Unable to send your message. Please try again or email us directly.'
        });
      }

      res.json({
        ok:true,
        reference,
        message:'Your enquiry has been submitted.'
      });

    } catch (e) {
      console.error(
        'Contact form error:',
        e.name
      );

      res.status(500).json({
        error:'Unable to submit your enquiry. Please try again.'
      });
    }
  });
};
