// Settings for the discussion under our own stories. Secrets come from env in
// production; locally they are generated once into data/ (gitignored).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '../data');
fs.mkdirSync(DATA_DIR, { recursive: true });

function secret(name) {
  if (process.env[name]) return process.env[name];
  const file = path.join(DATA_DIR, `.${name.toLowerCase()}`);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const v = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(file, v, { mode: 0o600 });
  return v;
}

module.exports = {
  DATA_DIR,
  SITE_URL: (process.env.SITE_URL || 'https://www.f1newsletter.com').replace(/\/$/, ''),
  CONTACT_EMAIL: 'online.easysolutions@gmail.com',
  ADMIN_PASSWORD: secret('ADMIN_PASSWORD'),
  SESSION_SECRET: secret('SESSION_SECRET'),
  IS_PROD: !!process.env.RAILWAY_ENVIRONMENT || process.env.NODE_ENV === 'production',
};
