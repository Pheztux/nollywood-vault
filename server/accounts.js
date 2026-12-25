
const db = require('./db');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { randomBytes, createHash } = require('crypto');

const ORIGIN =
  'https://nollywood-vault-client.vercel.app';

const ROLES = [
  'member', 'vip', 'moderator', 'editor', 'admin'
];

const STAFF = [
  'moderator', 'editor', 'admin', 'superadmin'
];

const text = (v, max = 500) =>
  String(v ?? '').trim().slice(0, max);

const ownerEmail = email =>
  !!process.env.ADMIN_EMAIL &&
  String(email || '').toLowerCase() ===
  process.env.ADMIN_EMAIL.trim().toLowerCase();

const roleOf = u => {
  if (
    ownerEmail(u?.email) &&
    u.google_sub &&
    u.google_email_authoritative
  ) return 'superadmin';

  const role = ROLES.includes(u?.role)
    ? u.role
    : 'member';

  if (
    STAFF.includes(role) &&
    (!u.google_sub || !u.google_email_authoritative)
  ) return 'member';

  return role;
};

const isAdmin = u => STAFF.includes(roleOf(u));

const publicUser = u => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: roleOf(u),
  admin: isAdmin(u),
  verification_deadline: u.verification_deadline
});

function restriction(u, checkDeadline = true) {
  if (u.blocked) {
    return 'Your account has been blocked.';
  }

  if (
    u.suspended_until &&
    new Date(u.suspended_until).getTime() > Date.now()
  ) {
    return 'Your account is temporarily suspended.';
  }

  if (
    checkDeadline &&
    u.verification_deadline &&
    new Date(u.verification_deadline).getTime() <= Date.now()
  ) {
    return 'Email verification is required.';
  }

  return '';
}

function session(u) {
  return {
    token: jwt.sign(
      {
        id: u.id,
        googleSub: u.google_sub,
        provider: 'google',
        sv: u.session_version || 0
      },
      process.env.JWT_SECRET,
      {
        algorithm: 'HS256',
        expiresIn: '30d'
      }
    ),
    user: publicUser(u)
  };
}

async function getUser(req) {
  let payload;

  try {
    payload = jwt.verify(
      (req.headers.authorization || '').split(' ')[1],
      process.env.JWT_SECRET,
      { algorithms: ['HS256'] }
    );

    if (
      payload.provider !== 'google' ||
      !payload.googleSub
    ) return null;

  } catch {
    return null;
  }

  const { rows } = await db.query(
    `SELECT * FROM users
     WHERE id=$1 AND google_sub=$2`,
    [payload.id, payload.googleSub]
  );

  const u = rows[0];

  if (
    !u ||
    (payload.sv ?? 0) !== u.session_version ||
    restriction(u)
  ) return null;

  return u;
}

function admin(req, res, next) {
  const role = roleOf(req.user);
  const path = req.path;

  let allowed = [
    'admin', 'superadmin'
  ].includes(role);

  if (role === 'moderator') {
    allowed = /^\/api\/admin\/requests(?:\/\d+)?$/
      .test(path);
  }

  if (role === 'editor') {
    allowed =
      /^\/api\/admin\/(?:collections(?:\/\d+)?|assign|youtube(?:\/channels)?|settings)$/
        .test(path) ||
      /^\/api\/movies(?:\/\d+)?$/.test(path);
  }

  return allowed
    ? next()
    : res.status(403).json({
        error: 'Your role does not have this permission.'
      });
}

async function transaction(fn) {
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    const result = await fn(client);

    await client.query('COMMIT');

    return result;

  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

async function notify(
  client, userId, title, message, link = null
) {
  if (!userId) return;

  await client.query(
    `INSERT INTO notifications(
       user_id,title,message,link
     ) VALUES($1,$2,$3,$4)`,
    [userId, title, message, link]
  );
}

async function audit(
  client, adminId, userId, action, details = {}
) {
  await client.query(
    `INSERT INTO admin_audit_logs(
       admin_id,target_user_id,action,details
     ) VALUES($1,$2,$3,$4::jsonb)`,
    [
      adminId,
      userId,
      action,
      JSON.stringify(details)
    ]
  );
}

async function finishLogin(user, profile) {
  return transaction(async client => {
    const { rows } = await client.query(
      'SELECT * FROM users WHERE id=$1 FOR UPDATE',
      [user.id]
    );

    let u = rows[0];

    if (!u || u.google_sub !== profile.sub) {
      return { error: 'Account unavailable.' };
    }

    const blocked = restriction(u, false);

    if (blocked) return { error: blocked };

    const authoritative =
      profile.email_verified === true &&
      (
        profile.email.toLowerCase().endsWith('@gmail.com') ||
        !!profile.hd
      );

    const freshCredential =
      !u.verification_requested_at ||
      Number(profile.iat) >= Math.ceil(
        new Date(
          u.verification_requested_at
        ).getTime() / 1000
      );

    if (authoritative && freshCredential) {
      const updated = await client.query(
        `UPDATE users SET
           verified_at=NOW(),
           verification_requested_at=NULL,
           verification_deadline=NULL
         WHERE id=$1 RETURNING *`,
        [u.id]
      );

      if (u.verification_requested_at) {
        await notify(
          client,
          u.id,
          'Account verified',
          'Your account verification is complete.'
        );

        await client.query(
          'DELETE FROM email_verifications WHERE user_id=$1',
          [u.id]
        );
      }

      u = updated.rows[0];
    }

    const denied = restriction(u);

    return denied
      ? { error: denied }
      : { user: u };
  });
}

const wrap = fn => (req, res, next) =>
  Promise.resolve()
    .then(() => fn(req, res, next))
    .catch(e => {
      console.error('Account operation:', e.code || e.name);

      res.status(e.status || 500).json({
        error: e.status
          ? e.message
          : 'Unable to complete this account operation.'
      });
    });

function fail(status, message) {
  throw Object.assign(
    new Error(message),
    { status }
  );
}

function managers(req, res, next) {
  return ['admin', 'superadmin'].includes(roleOf(req.user))
    ? next()
    : res.status(403).json({ error: 'Access denied.' });
}

function canManage(actor, target) {
  if (
    ownerEmail(target.email) ||
    actor.id === target.id
  ) return false;

  if (roleOf(actor) === 'superadmin') return true;

  return (
    roleOf(actor) === 'admin' &&
    ['member', 'vip'].includes(target.role)
  );
}

async function sendEmail(to, subject, message) {
  if (
    !process.env.RESEND_API_KEY ||
    !process.env.EMAIL_FROM
  ) {
    return false;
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

    return response.ok;

  } catch {
    return false;
  }
}

const digest = value =>
  createHash('sha256').update(value).digest('hex');

function install(app, auth) {

  // LIST USERS

  app.get(
    '/api/admin/users',
    auth,
    managers,
    wrap(async (req, res) => {
      const { rows } = await db.query(
        `SELECT id,name,email,role,blocked,
           suspended_until,verification_deadline,
           verified_at,created_at,last_active_at,
           google_sub IS NOT NULL AS google_linked
         FROM users
         ORDER BY id DESC LIMIT 5000`
      );

      res.json(rows.map(u => ({
        ...u,
        role: ownerEmail(u.email)
          ? 'superadmin'
          : u.role,

        protected: ownerEmail(u.email),
        manageable: canManage(req.user, u),

        status: u.blocked
          ? 'Blocked'
          : u.suspended_until &&
            new Date(u.suspended_until) > new Date()
            ? 'Suspended'
            : u.verification_deadline
              ? 'Verification required'
              : u.google_linked
                ? 'Active'
                : 'Awaiting registration'
      })));
    })
  );

  // ADD OR INVITE A USER

  app.post(
    '/api/admin/users',
    auth,
    managers,
    wrap(async (req, res) => {
      const name = text(req.body.name, 100);
      const email = text(
        req.body.email, 254
      ).toLowerCase();

      if (
        !name ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        ownerEmail(email)
      ) fail(400, 'Enter a valid name and email.');

      const password = await bcrypt.hash(
        randomBytes(32).toString('hex'), 10
      );

      await transaction(async client => {
        await client.query(
          'LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE'
        );

        const found = await client.query(
          'SELECT id FROM users WHERE lower(email)=$1',
          [email]
        );

        if (found.rows.length) {
          fail(409, 'This email is already registered.');
        }

        const result = await client.query(
          `INSERT INTO users(
             name,email,password_hash,role,created_at
           ) VALUES($1,$2,$3,'member',NOW())
           RETURNING id`,
          [name, email, password]
        );

        await audit(
          client,
          req.user.id,
          result.rows[0].id,
          'invite_user'
        );
      });

      const emailSent = await sendEmail(
        email,
        'Welcome to NollyMovies',
        `You have been invited to NollyMovies.\n\n` +
        `Sign in with your Google account: ${ORIGIN}/?browse&reauth=1`
      );

      res.json({ ok: true, emailSent });
    })
  );

  // ACCOUNT MANAGEMENT

  app.post(
    '/api/admin/users/:id/action',
    auth,
    managers,
    wrap(async (req, res) => {
      const action = text(req.body.action, 50);

      const allowed = [
        'block', 'unblock', 'suspend', 'unsuspend',
        'verify', 'cancel_verification',
        'reset_sessions', 'recovery_email',
        'role', 'notify'
      ];

      if (!allowed.includes(action)) {
        fail(400, 'Invalid action.');
      }

      let verificationToken = null;

      const target = await transaction(async client => {
        const { rows } = await client.query(
          'SELECT * FROM users WHERE id=$1 FOR UPDATE',
          [req.params.id]
        );

        const u = rows[0];

        if (!u) fail(404, 'User not found.');

        if (!canManage(req.user, u)) {
          fail(403, 'This account is protected.');
        }

        const update = async (sql, values = []) =>
          client.query(
            `UPDATE users SET ${sql} WHERE id=$1`,
            [u.id, ...values]
          );

        switch (action) {
          case 'block':
            await update(
              'blocked=TRUE,session_version=session_version+1'
            );
            break;

          case 'unblock':
            await update('blocked=FALSE');
            break;

          case 'suspend': {
            const days = Number(req.body.days);

            if (
              !Number.isInteger(days) ||
              days < 1 || days > 365
            ) fail(400, 'Choose 1 to 365 days.');

            await update(
              `suspended_until=NOW()+($2::int*INTERVAL '1 day'),
               session_version=session_version+1`,
              [days]
            );

            await notify(
              client, u.id,
              'Account suspended',
              `Your account has been suspended for ${days} day(s).`
            );
            break;
          }

          case 'unsuspend':
            await update('suspended_until=NULL');
            break;

          case 'reset_sessions':
            await update(
              'session_version=session_version+1'
            );

            await notify(
              client, u.id,
              'Sessions reset',
              'Please sign in again with Google.'
            );
            break;

          case 'verify': {
            if (
              !u.google_email_authoritative &&
              (
                !process.env.RESEND_API_KEY ||
                !process.env.EMAIL_FROM
              )
            ) {
              fail(
                400,
                'Configure email delivery for this account first.'
              );
            }

            await update(
              `verification_requested_at=NOW(),
               verification_deadline=NOW()+INTERVAL '24 hours'`
            );

            await client.query(
              'DELETE FROM email_verifications WHERE user_id=$1',
              [u.id]
            );

            if (
              process.env.RESEND_API_KEY &&
              process.env.EMAIL_FROM
            ) {
              verificationToken =
                randomBytes(32).toString('hex');

              await client.query(
                `INSERT INTO email_verifications(
                   token_hash,user_id,email,expires_at
                 ) VALUES(
                   $1,$2,$3,NOW()+INTERVAL '24 hours'
                 )`,
                [
                  digest(verificationToken),
                  u.id,
                  u.email
                ]
              );
            }

            await notify(
              client, u.id,
              'Verify your email',
              'Verify within 24 hours. Gmail and Google Workspace users can sign in again with Google.',
              '/?browse&reauth=1'
            );

            break;
          }

          case 'cancel_verification':
            await update(
              `verification_requested_at=NULL,
               verification_deadline=NULL`
            );

            await client.query(
              'DELETE FROM email_verifications WHERE user_id=$1',
              [u.id]
            );
            break;

          case 'role': {
            if (
              roleOf(req.user) !== 'superadmin' ||
              !ROLES.includes(req.body.role)
            ) fail(403, 'Only the owner can assign roles.');

            if (
              STAFF.includes(req.body.role) &&
              (
                !u.google_sub ||
                !u.google_email_authoritative
              )
            ) fail(400, 'Staff must have a verified Google account.');

            await update(
              'role=$2,session_version=session_version+1',
              [req.body.role]
            );

            await notify(
              client, u.id,
              'Account privileges updated',
              `Your new role is ${req.body.role}.`
            );

            break;
          }

          case 'notify': {
            const title = text(req.body.title, 120);
            const message = text(req.body.message, 1000);

            if (!title || !message) {
              fail(400, 'Enter a title and message.');
            }

            await notify(
              client, u.id, title, message
            );
            break;
          }

          case 'recovery_email':
            if (
              !process.env.RESEND_API_KEY ||
              !process.env.EMAIL_FROM
            ) fail(400, 'Email delivery is not configured.');

            break;
        }

        await audit(
          client,
          req.user.id,
          u.id,
          action,
          {
            days: req.body.days || null,
            role: req.body.role || null
          }
        );

        return u;
      });

      let emailSent = null;

      if (action === 'verify' && verificationToken) {
        emailSent = await sendEmail(
          target.email,
          'Verify your NollyMovies email',
          'Please verify your email within 24 hours:\n\n' +
          `${ORIGIN}/?browse#verify=${verificationToken}`
        );
      }

      if (action === 'recovery_email') {
        emailSent = await sendEmail(
          target.email,
          'NollyMovies account recovery',
          `Sign in again securely using Google:\n\n` +
          `${ORIGIN}/?browse&reauth=1\n\n` +
          'If you did not request this, you can ignore it.'
        );
      }

      res.json({ ok: true, emailSent });
    })
  );

  // EMAIL VERIFICATION

  app.post(
    '/api/account/verify-email',
    wrap(async (req, res) => {
      const token = text(req.body.token, 64);

      if (!/^[a-f0-9]{64}$/.test(token)) {
        fail(400, 'Invalid verification link.');
      }

      await transaction(async client => {
        const hash = digest(token);

        const lookup = await client.query(
          `SELECT user_id FROM email_verifications
           WHERE token_hash=$1 AND expires_at>NOW()`,
          [hash]
        );

        if (!lookup.rows[0]) {
          fail(400, 'This verification link has expired or been used.');
        }

        const user = await client.query(
          'SELECT * FROM users WHERE id=$1 FOR UPDATE',
          [lookup.rows[0].user_id]
        );

        const { rows } = await client.query(
          `DELETE FROM email_verifications
           WHERE token_hash=$1 AND expires_at>NOW()
           RETURNING user_id,email`,
          [hash]
        );

        const u = user.rows[0];
        const v = rows[0];

        if (!u || !v || u.email !== v.email) {
          fail(400, 'This verification link is no longer valid.');
        }

        await client.query(
          `UPDATE users SET
             verified_at=NOW(),
             verification_requested_at=NULL,
             verification_deadline=NULL
           WHERE id=$1`,
          [v.user_id]
        );

        await notify(
          client, v.user_id,
          'Email verified',
          'Your email address has been verified.'
        );
      });

      res.json({ ok: true });
    })
  );

  // NOTIFICATIONS

  app.get(
    '/api/notifications',
    auth,
    wrap(async (req, res) => {
      const { rows } = await db.query(
        `SELECT id,title,message,link,is_read,created_at
         FROM notifications
         WHERE user_id=$1
         ORDER BY created_at DESC,id DESC
         LIMIT 100`,
        [req.user.id]
      );

      const count = await db.query(
        `SELECT COUNT(*)::int AS unread
         FROM notifications
         WHERE user_id=$1 AND is_read=FALSE`,
        [req.user.id]
      );

      res.json({
        items: rows,
        unread: count.rows[0].unread
      });
    })
  );

  app.post(
    '/api/notifications/read',
    auth,
    wrap(async (req, res) => {
      await db.query(
        `UPDATE notifications SET is_read=TRUE
         WHERE user_id=$1`,
        [req.user.id]
      );

      res.json({ ok: true });
    })
  );

  // RESET OWN SESSIONS

  app.post(
    '/api/account/reset-sessions',
    auth,
    wrap(async (req, res) => {
      await db.query(
        `UPDATE users SET
           session_version=session_version+1
         WHERE id=$1`,
        [req.user.id]
      );

      res.json({ ok: true });
    })
  );

  // MOVIE REQUEST STATUS AND NOTIFICATIONS

  app.put(
    '/api/admin/requests/:id',
    auth,
    admin,
    wrap(async (req, res) => {
      const status = req.body.status;

      if (![
        'pending', 'approved', 'fulfilled', 'rejected'
      ].includes(status)) {
        fail(400, 'Invalid request status.');
      }

      await transaction(async client => {
        const { rows } = await client.query(
          `SELECT * FROM movie_requests
           WHERE id=$1 FOR UPDATE`,
          [req.params.id]
        );

        const request = rows[0];

        if (!request) fail(404, 'Request not found.');

        let movieId =
          req.body.fulfilled_movie_id ||
          request.fulfilled_movie_id ||
          null;

        if (status === 'fulfilled') {
          if (!movieId) {
            fail(400, 'Select the available movie first.');
          }

          const movie = await client.query(
            'SELECT id FROM movies WHERE id=$1',
            [movieId]
          );

          if (!movie.rows[0]) {
            fail(400, 'The selected movie does not exist.');
          }

          movieId = movie.rows[0].id;
        } else {
          movieId = null;
        }

        await client.query(
          `UPDATE movie_requests SET
             status=$1,admin_note=$2,
             fulfilled_movie_id=$3
           WHERE id=$4`,
          [
            status,
            text(req.body.admin_note, 1000),
            movieId,
            request.id
          ]
        );

        if (
          request.status !== status ||
          request.fulfilled_movie_id !== movieId
        ) {
          const titles = {
            pending: 'Movie request reopened',
            approved: 'Movie request approved',
            fulfilled: 'Your movie is ready!',
            rejected: 'Movie request update'
          };

          const messages = {
            pending: `Your request for ${request.movie_title} is under review.`,
            approved: `Your request for ${request.movie_title} has been approved.`,
            fulfilled: `${request.movie_title} is now available on NollyMovies.`,
            rejected: `We cannot fulfil your request for ${request.movie_title} at this time.`
          };

          await notify(
            client,
            request.user_id,
            titles[status],
            messages[status],
            movieId ? `/movie/${movieId}` : null
          );
        }

        await audit(
          client,
          req.user.id,
          request.user_id,
          'request_status',
          { request_id: request.id, status }
        );
      });

      res.json({ ok: true });
    })
  );

  // AUDIT LOG

  app.get(
    '/api/admin/audit',
    auth,
    managers,
    wrap(async (req, res) => {
      const { rows } = await db.query(
        `SELECT a.id,a.action,a.details,a.created_at,
           u.name AS administrator,
           t.name AS target_user
         FROM admin_audit_logs a
         LEFT JOIN users u ON u.id=a.admin_id
         LEFT JOIN users t ON t.id=a.target_user_id
         ORDER BY a.created_at DESC LIMIT 500`
      );

      res.json(rows);
    })
  );
}

module.exports = {
  isAdmin,
  publicUser,
  session,
  getUser,
  admin,
  finishLogin,
  install
};
