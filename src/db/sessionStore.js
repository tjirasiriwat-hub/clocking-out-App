/**
 * express-session store backed by our own database, on either driver.
 * Session state stays server-side — the browser only ever holds a signed,
 * HTTP-only session id cookie.
 */
const session = require('express-session');
const db = require('./connection');

class DbSessionStore extends session.Store {
  constructor() {
    super();
    this._prune();
    this._interval = setInterval(() => this._prune(), 15 * 60 * 1000);
    this._interval.unref();
  }

  _prune() {
    db.run('DELETE FROM sessions WHERE expires < ?', [Date.now()]).catch((err) =>
      console.error('Session prune failed:', err.message)
    );
  }

  get(sid, cb) {
    db.get('SELECT sess, expires FROM sessions WHERE sid = ?', [sid])
      .then((row) => {
        if (!row || Number(row.expires) < Date.now()) return cb(null, null);
        cb(null, JSON.parse(row.sess));
      })
      .catch(cb);
  }

  set(sid, sessionData, cb) {
    const maxAge = sessionData.cookie && sessionData.cookie.maxAge ? sessionData.cookie.maxAge : 86400000;
    const expires = Date.now() + maxAge;
    db.run(
      `INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?)
       ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires`,
      [sid, JSON.stringify(sessionData), expires]
    )
      .then(() => cb && cb(null))
      .catch((err) => cb && cb(err));
  }

  destroy(sid, cb) {
    db.run('DELETE FROM sessions WHERE sid = ?', [sid])
      .then(() => cb && cb(null))
      .catch((err) => cb && cb(err));
  }

  touch(sid, sessionData, cb) {
    const maxAge = sessionData.cookie && sessionData.cookie.maxAge ? sessionData.cookie.maxAge : 86400000;
    db.run('UPDATE sessions SET expires = ? WHERE sid = ?', [Date.now() + maxAge, sid])
      .then(() => cb && cb(null))
      .catch((err) => cb && cb(err));
  }
}

module.exports = DbSessionStore;
