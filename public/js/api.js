/**
 * Thin API client.
 *
 * Responsibilities:
 *   * carries the session cookie (credentials: 'same-origin');
 *   * fetches and caches a CSRF token, and transparently retries once
 *     when the server reports the token is stale (which happens right
 *     after login, since logging in regenerates the session id);
 *   * normalises server errors into an ApiError carrying the stable
 *     `code`, which the caller translates via i18n.tError().
 *
 * No token, password, or attendance data is ever written to localStorage.
 */
(function (global) {
  'use strict';

  var csrfToken = null;

  function ApiError(code, message, status, details) {
    this.name = 'ApiError';
    this.code = code;
    this.message = message || code;
    this.status = status;
    this.details = details;
  }
  ApiError.prototype = Object.create(Error.prototype);

  async function fetchCsrfToken() {
    var res = await fetch('/api/csrf-token', { credentials: 'same-origin' });
    if (!res.ok) throw new ApiError('INTERNAL_ERROR', 'Could not obtain security token', res.status);
    var data = await res.json();
    csrfToken = data.csrfToken;
    return csrfToken;
  }

  async function request(method, url, options) {
    options = options || {};
    var isWrite = method !== 'GET' && method !== 'HEAD';

    if (isWrite && !csrfToken) await fetchCsrfToken();

    async function send() {
      var headers = Object.assign({}, options.headers || {});
      if (isWrite) headers['X-CSRF-Token'] = csrfToken;

      var body = options.body;
      // FormData sets its own multipart boundary — never override it.
      if (body && !(body instanceof FormData) && typeof body === 'object') {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(body);
      }

      return fetch(url, { method: method, headers: headers, body: body, credentials: 'same-origin' });
    }

    var res;
    try {
      res = await send();
    } catch (e) {
      throw new ApiError('NETWORK', 'Network error', 0);
    }

    // A stale token is expected immediately after login; refresh and retry once.
    if (res.status === 403 && isWrite) {
      var peek = await res.clone().json().catch(function () { return null; });
      if (peek && peek.error && peek.error.code === 'INVALID_CSRF') {
        await fetchCsrfToken();
        res = await send();
      }
    }

    if (res.status === 204) return null;

    var contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      if (!res.ok) throw new ApiError('INTERNAL_ERROR', 'Unexpected server response', res.status);
      return res;
    }

    var data = await res.json().catch(function () { return null; });

    if (!res.ok) {
      var err = (data && data.error) || {};
      throw new ApiError(err.code || 'INTERNAL_ERROR', err.message, res.status, err.details);
    }

    return data;
  }

  var api = {
    ApiError: ApiError,
    get: function (url) { return request('GET', url); },
    post: function (url, body) { return request('POST', url, { body: body }); },
    put: function (url, body) { return request('PUT', url, { body: body }); },
    resetCsrf: function () { csrfToken = null; },

    login: function (username, password) {
      // The session id changes on login, invalidating the current token.
      var p = request('POST', '/api/auth/login', { body: { username: username, password: password } });
      return p.then(function (result) {
        csrfToken = null;
        return result;
      });
    },
    logout: function () {
      return request('POST', '/api/auth/logout').then(function (r) {
        csrfToken = null;
        return r;
      });
    },
    me: function () { return request('GET', '/api/auth/me'); },
    serverTime: function () { return request('GET', '/api/time'); },
    today: function () { return request('GET', '/api/attendance/today'); },
    history: function (params) {
      var qs = new URLSearchParams();
      Object.keys(params || {}).forEach(function (k) {
        if (params[k]) qs.set(k, params[k]);
      });
      var q = qs.toString();
      return request('GET', '/api/attendance/history' + (q ? '?' + q : ''));
    },
    submitAttendance: function (action, formData) {
      return request('POST', '/api/attendance/' + action, { body: formData });
    },
  };

  /**
   * Roles with access to the admin console. `owner` is a superset of
   * `admin`, so both land in the same interface; the server decides what
   * each may actually do.
   */
  api.isManagement = function (employee) {
    return !!employee && (employee.role === 'admin' || employee.role === 'owner');
  };

  /** Where a signed-in user belongs after login. */
  api.homePathFor = function (employee) {
    return api.isManagement(employee) ? '/admin/index.html' : '/dashboard.html';
  };

  /**
   * Redirects to the login page when the session is gone. Every page
   * guards itself this way — but note the real access control is on the
   * server; this only avoids showing an empty screen.
   */
  api.requireSession = async function (options) {
    options = options || {};
    try {
      var data = await api.me();
      if (options.adminOnly && !api.isManagement(data.employee)) {
        window.location.href = '/dashboard.html';
        return null;
      }
      return data.employee;
    } catch (e) {
      window.location.href = '/index.html';
      return null;
    }
  };

  global.api = api;
})(window);
