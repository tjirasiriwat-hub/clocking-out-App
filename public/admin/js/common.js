/**
 * Shared helpers for the admin console.
 *
 * The session guard here is a convenience only — every /api/admin/* route
 * independently enforces the admin role on the server, so a non-admin who
 * loads these pages directly still gets 403s from the API.
 */
(function (global) {
  'use strict';

  var admin = {};

  /** Escapes text for safe insertion; used only where we build HTML strings. */
  function esc(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  admin.esc = esc;

  /** Creates an element with text content — avoids innerHTML entirely. */
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }
  admin.el = el;

  admin.cell = function (text, className) {
    return el('td', className, text === null || text === undefined || text === '' ? '—' : text);
  };

  admin.badge = function (status, labelKey) {
    var span = el('span', 'badge badge--' + (status || 'none'), i18n.t(labelKey || 'verification.' + (status || 'none')));
    return span;
  };

  /** Marks the current page in the tab bar. */
  admin.markActiveTab = function () {
    var here = window.location.pathname.split('/').pop() || 'index.html';
    document.querySelectorAll('.tabs a').forEach(function (a) {
      var target = a.getAttribute('href').split('/').pop();
      a.classList.toggle('active', target === here);
    });
  };

  var errorBox = null;
  admin.showError = function (code) {
    errorBox = errorBox || document.getElementById('error');
    if (!errorBox) return;
    errorBox.dataset.code = code;
    errorBox.textContent = i18n.tError(code);
    errorBox.className = 'alert alert--error';
    errorBox.hidden = false;
  };

  admin.showSuccess = function (messageKey) {
    errorBox = errorBox || document.getElementById('error');
    if (!errorBox) return;
    delete errorBox.dataset.code;
    errorBox.dataset.successKey = messageKey;
    errorBox.textContent = i18n.t(messageKey);
    errorBox.className = 'alert alert--success';
    errorBox.hidden = false;
    setTimeout(function () { errorBox.hidden = true; }, 3000);
  };

  admin.hideError = function () {
    errorBox = errorBox || document.getElementById('error');
    if (errorBox) errorBox.hidden = true;
  };

  /** Boots a page: i18n, tabs, logout wiring, and the admin session check. */
  admin.init = async function (onReady) {
    i18n.init();
    admin.markActiveTab();

    var logout = document.getElementById('logout');
    if (logout) {
      logout.addEventListener('click', async function () {
        try { await api.logout(); } catch (e) { /* proceed regardless */ }
        window.location.replace('/index.html');
      });
    }

    var employee = await api.requireSession({ adminOnly: true });
    if (!employee) return;

    var nameEl = document.getElementById('admin-name');
    if (nameEl) nameEl.textContent = employee.displayName;

    document.addEventListener('languagechange', function () {
      admin.markActiveTab();
      var box = document.getElementById('error');
      if (box && !box.hidden) {
        if (box.dataset.code) box.textContent = i18n.tError(box.dataset.code);
        else if (box.dataset.successKey) box.textContent = i18n.t(box.dataset.successKey);
      }
    });

    if (onReady) await onReady(employee);
  };

  /** Populates a <select> with the store list. */
  admin.fillStoreSelect = function (select, stores, options) {
    options = options || {};
    select.innerHTML = '';
    if (options.includeAll) {
      var all = el('option', null, i18n.t('admin.allStores'));
      all.value = '';
      select.appendChild(all);
    }
    if (options.includeNone) {
      var none = el('option', null, '—');
      none.value = '';
      select.appendChild(none);
    }
    stores.forEach(function (s) {
      var opt = el('option', null, s.store_code + ' — ' + s.store_name);
      opt.value = s.id;
      select.appendChild(opt);
    });
  };

  /** Simple modal controller bound to a [data-modal] element. */
  admin.modal = function (id) {
    var root = document.getElementById(id);
    var controller = {
      root: root,
      open: function () { root.hidden = false; },
      close: function () { root.hidden = true; },
    };
    root.addEventListener('click', function (e) {
      if (e.target === root) controller.close();
    });
    root.querySelectorAll('[data-modal-close]').forEach(function (btn) {
      btn.addEventListener('click', function (e) { e.preventDefault(); controller.close(); });
    });
    return controller;
  };

  /** Builds a query string from a filter object, skipping empty values. */
  admin.qs = function (params) {
    var search = new URLSearchParams();
    Object.keys(params).forEach(function (key) {
      if (params[key] !== '' && params[key] !== null && params[key] !== undefined) {
        search.set(key, params[key]);
      }
    });
    var str = search.toString();
    return str ? '?' + str : '';
  };

  global.admin = admin;
})(window);
