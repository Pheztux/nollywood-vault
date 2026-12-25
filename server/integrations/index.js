
const accounts = require('../accounts');
const email = require('./email');
const ai = require('./ai');
const advertisements = require('./advertisements');

module.exports = function installIntegrations(app, auth) {

  const wrap = fn => (req, res, next) =>
    Promise.resolve()
      .then(() => fn(req, res, next))
      .catch(error => {
        console.error(
          'Integration error:',
          error.code || error.name
        );

        res.status(500).json({
          error: 'Unable to complete the integration operation.'
        });
      });

  const owner = (req, res, next) => {
    if (
      accounts.publicUser(req.user).role === 'superadmin'
    ) {
      return next();
    }

    res.status(403).json({
      error: 'Only the website owner can manage this integration.'
    });
  };

  const manager = (req, res, next) => {
    const role = accounts.publicUser(req.user).role;

    if (['admin', 'superadmin'].includes(role)) {
      return next();
    }

    res.status(403).json({
      error: 'Administrator privileges required.'
    });
  };

  email.install(app, auth, owner);
  ai.install(app, auth, owner, wrap);
  advertisements.install(app, auth, manager, wrap);
};
