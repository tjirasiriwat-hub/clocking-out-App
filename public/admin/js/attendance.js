(function () {
  'use strict';

  var TZ = 'Asia/Bangkok';
  var state = { records: [], employees: [], stores: [], editing: null };
  var correctModal;

  var els = {
    rows: document.getElementById('rows'),
    empty: document.getElementById('empty'),
    fEmployee: document.getElementById('f-employee'),
    fStore: document.getElementById('f-store'),
    fDate: document.getElementById('f-date'),
    fMonth: document.getElementById('f-month'),
    auditRows: document.getElementById('audit-rows'),
    auditEmpty: document.getElementById('audit-empty'),
    saveBtn: document.getElementById('c-save'),
  };

  /* ------------------------- timezone conversion -------------------------
     <input type="datetime-local"> works in the *browser's* local zone, but
     attendance is always reasoned about in the store's business timezone.
     These helpers convert between an absolute ISO instant and the wall
     clock an admin in Bangkok expects to see and type.
     --------------------------------------------------------------------- */

  function tzOffsetMinutes(date, timeZone) {
    var dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone, hour12: false,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    var p = {};
    dtf.formatToParts(date).forEach(function (part) {
      if (part.type !== 'literal') p[part.type] = part.value;
    });
    var asUtc = Date.UTC(
      Number(p.year), Number(p.month) - 1, Number(p.day),
      Number(p.hour) % 24, Number(p.minute), Number(p.second)
    );
    return (asUtc - date.getTime()) / 60000;
  }

  /** ISO instant -> "YYYY-MM-DDTHH:mm:ss" as read in the business timezone. */
  function isoToLocalInput(iso) {
    if (!iso) return '';
    var date = new Date(iso);
    var p = {};
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ, hour12: false,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(date).forEach(function (part) {
      if (part.type !== 'literal') p[part.type] = part.value;
    });
    var hour = p.hour === '24' ? '00' : p.hour;
    return p.year + '-' + p.month + '-' + p.day + 'T' + hour + ':' + p.minute + ':' + p.second;
  }

  /** "YYYY-MM-DDTHH:mm[:ss]" read as business-timezone wall time -> ISO UTC. */
  function localInputToIso(value) {
    if (!value) return null;
    var m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (!m) return null;
    var guess = Date.UTC(
      Number(m[1]), Number(m[2]) - 1, Number(m[3]),
      Number(m[4]), Number(m[5]), Number(m[6] || 0)
    );
    // One refinement pass settles any offset change near the boundary.
    var offset = tzOffsetMinutes(new Date(guess), TZ);
    var actual = guess - offset * 60000;
    offset = tzOffsetMinutes(new Date(actual), TZ);
    return new Date(guess - offset * 60000).toISOString();
  }

  /* ------------------------------ rendering ------------------------------ */

  function render() {
    els.rows.innerHTML = '';
    els.empty.hidden = state.records.length > 0;

    state.records.forEach(function (r) {
      var tr = document.createElement('tr');
      tr.appendChild(admin.cell(r.attendanceDateDisplay, 'mono'));
      tr.appendChild(admin.cell(r.employeeCode, 'mono'));
      tr.appendChild(admin.cell(r.employeeName));
      tr.appendChild(admin.cell(r.storeCode, 'mono'));
      tr.appendChild(admin.cell(r.checkInTimeDisplay, 'mono'));
      tr.appendChild(admin.cell(r.checkOutTimeDisplay, 'mono'));
      tr.appendChild(admin.cell(r.workedDisplay, 'mono'));

      var vTd = document.createElement('td');
      vTd.appendChild(admin.badge(r.checkInVerificationStatus));
      tr.appendChild(vTd);

      var aTd = document.createElement('td');
      var btn = admin.el('button', 'btn btn--secondary btn--sm', i18n.t('admin.correct'));
      btn.type = 'button';
      btn.addEventListener('click', function () { openCorrect(r); });
      aTd.appendChild(btn);
      tr.appendChild(aTd);

      els.rows.appendChild(tr);
    });
  }

  function filters() {
    return {
      employeeId: els.fEmployee.value,
      storeId: els.fStore.value,
      date: els.fDate.value,
      month: els.fMonth.value,
    };
  }

  async function load() {
    admin.hideError();
    try {
      var data = await api.get('/api/admin/attendance' + admin.qs(filters()));
      state.records = data.records;
      render();
    } catch (err) {
      admin.showError(err.code || 'INTERNAL_ERROR');
    }
  }

  /* ----------------------------- corrections ----------------------------- */

  async function openCorrect(record) {
    state.editing = record;
    document.getElementById('c-target').textContent =
      record.employeeCode + ' — ' + record.employeeName + ' · ' + record.attendanceDateDisplay;
    document.getElementById('c-in').value = isoToLocalInput(record.checkInTime);
    document.getElementById('c-out').value = isoToLocalInput(record.checkOutTime);
    document.getElementById('c-reason').value = '';
    // Remember exactly what was rendered into the inputs. Comparing against
    // these strings (rather than re-deriving an ISO instant) means a field
    // the admin never touched is never sent — otherwise the second-precision
    // datetime-local input would silently strip the stored milliseconds and
    // log a correction nobody made.
    state.initialInputs = {
      checkIn: document.getElementById('c-in').value,
      checkOut: document.getElementById('c-out').value,
    };
    await loadAudit(record.id);
    correctModal.open();
  }

  async function loadAudit(attendanceId) {
    els.auditRows.innerHTML = '';
    try {
      var data = await api.get('/api/admin/attendance/' + attendanceId + '/audit');
      els.auditEmpty.hidden = data.audit.length > 0;
      data.audit.forEach(function (a) {
        var tr = document.createElement('tr');
        tr.appendChild(admin.cell(a.field_changed, 'mono'));
        tr.appendChild(admin.cell(a.old_value, 'mono'));
        tr.appendChild(admin.cell(a.new_value, 'mono'));
        tr.appendChild(admin.cell(a.reason));
        tr.appendChild(admin.cell(a.admin_name || a.admin_code));
        tr.appendChild(admin.cell(new Date(a.changed_at).toLocaleString(), 'mono'));
        els.auditRows.appendChild(tr);
      });
    } catch (err) {
      els.auditEmpty.hidden = false;
    }
  }

  document.getElementById('correct-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    admin.hideError();

    var reason = document.getElementById('c-reason').value.trim();
    if (reason.length < 3) {
      admin.showError('REASON_REQUIRED');
      return;
    }

    els.saveBtn.disabled = true;
    var payload = { reason: reason };

    // Only send fields the admin actually edited, so the audit trail records
    // real corrections and nothing else.
    var inValue = document.getElementById('c-in').value;
    var outValue = document.getElementById('c-out').value;
    if (inValue !== state.initialInputs.checkIn) payload.checkInTime = localInputToIso(inValue);
    if (outValue !== state.initialInputs.checkOut) payload.checkOutTime = localInputToIso(outValue);

    if (payload.checkInTime === undefined && payload.checkOutTime === undefined) {
      correctModal.close();
      return;
    }

    try {
      await api.put('/api/admin/attendance/' + state.editing.id, payload);
      correctModal.close();
      admin.showSuccess('admin.saved');
      await load();
    } catch (err) {
      admin.showError(err.code || 'INTERNAL_ERROR');
    } finally {
      els.saveBtn.disabled = false;
    }
  });

  /* -------------------------------- export ------------------------------- */

  document.getElementById('export').addEventListener('click', function () {
    // A plain navigation lets the browser handle the download and carries
    // the session cookie; the endpoint is a GET so no CSRF token is needed.
    window.location.href = '/api/admin/reports/export' + admin.qs(filters());
  });

  document.getElementById('apply').addEventListener('click', load);
  document.getElementById('clear').addEventListener('click', function () {
    els.fEmployee.value = '';
    els.fStore.value = '';
    els.fDate.value = '';
    els.fMonth.value = '';
    load();
  });

  document.addEventListener('languagechange', render);

  admin.init(async function () {
    correctModal = admin.modal('correct-modal');
    try {
      var stores = await api.get('/api/admin/stores');
      state.stores = stores.stores;
      admin.fillStoreSelect(els.fStore, state.stores, { includeAll: true });

      var employees = await api.get('/api/admin/employees');
      state.employees = employees.employees;
      els.fEmployee.innerHTML = '';
      var all = admin.el('option', null, i18n.t('admin.allEmployees'));
      all.value = '';
      els.fEmployee.appendChild(all);
      state.employees.forEach(function (e) {
        var opt = admin.el('option', null, e.employeeCode + ' — ' + e.displayName);
        opt.value = e.id;
        els.fEmployee.appendChild(opt);
      });
    } catch (err) {
      admin.showError(err.code || 'INTERNAL_ERROR');
    }
    await load();
  });
})();
