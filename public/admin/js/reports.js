(function () {
  'use strict';

  var state = { records: [], perEmployee: [] };

  var els = {
    rows: document.getElementById('rows'),
    empty: document.getElementById('empty'),
    fMonth: document.getElementById('f-month'),
    fStore: document.getElementById('f-store'),
    fEmployee: document.getElementById('f-employee'),
  };

  function hhmm(totalMinutes) {
    var hours = Math.floor(totalMinutes / 60);
    var mins = totalMinutes % 60;
    return hours + 'h ' + String(mins).padStart(2, '0') + 'm';
  }

  function businessMonth() {
    var p = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit' })
      .formatToParts(new Date())
      .forEach(function (part) { if (part.type !== 'literal') p[part.type] = part.value; });
    return p.year + '-' + p.month;
  }

  /** Rolls the flat record list up per employee for the summary table. */
  function summarise() {
    var byEmployee = new Map();
    state.records.forEach(function (r) {
      var key = r.employeeCode;
      if (!byEmployee.has(key)) {
        byEmployee.set(key, {
          employeeCode: r.employeeCode,
          employeeName: r.employeeName,
          storeCode: r.storeCode,
          days: 0,
          totalMinutes: 0,
        });
      }
      var row = byEmployee.get(key);
      row.days += 1;
      row.totalMinutes += r.workedMinutes || 0;
    });
    state.perEmployee = Array.from(byEmployee.values()).sort(function (a, b) {
      return a.employeeCode.localeCompare(b.employeeCode);
    });
  }

  function render() {
    var totalMinutes = state.records.reduce(function (sum, r) { return sum + (r.workedMinutes || 0); }, 0);
    var completed = state.records.filter(function (r) { return r.checkOutTime; }).length;
    var open = state.records.filter(function (r) { return r.checkInTime && !r.checkOutTime; }).length;

    document.getElementById('r-records').textContent = state.records.length;
    document.getElementById('r-hours').textContent = hhmm(totalMinutes);
    document.getElementById('r-avg').textContent = hhmm(completed ? Math.round(totalMinutes / completed) : 0);
    document.getElementById('r-open').textContent = open;

    els.rows.innerHTML = '';
    els.empty.hidden = state.perEmployee.length > 0;
    state.perEmployee.forEach(function (row) {
      var tr = document.createElement('tr');
      tr.appendChild(admin.cell(row.employeeCode, 'mono'));
      tr.appendChild(admin.cell(row.employeeName));
      tr.appendChild(admin.cell(row.storeCode, 'mono'));
      tr.appendChild(admin.cell(row.days, 'mono'));
      tr.appendChild(admin.cell(hhmm(row.totalMinutes), 'mono'));
      els.rows.appendChild(tr);
    });
  }

  function filters() {
    return {
      month: els.fMonth.value,
      storeId: els.fStore.value,
      employeeId: els.fEmployee.value,
    };
  }

  async function load() {
    admin.hideError();
    try {
      var data = await api.get('/api/admin/attendance' + admin.qs(filters()));
      state.records = data.records;
      summarise();
      render();
    } catch (err) {
      admin.showError(err.code || 'INTERNAL_ERROR');
    }
  }

  document.getElementById('apply').addEventListener('click', load);
  document.getElementById('export').addEventListener('click', function () {
    window.location.href = '/api/admin/reports/export' + admin.qs(filters());
  });

  document.addEventListener('languagechange', render);

  admin.init(async function () {
    els.fMonth.value = businessMonth();
    try {
      var stores = await api.get('/api/admin/stores');
      admin.fillStoreSelect(els.fStore, stores.stores, { includeAll: true });

      var employees = await api.get('/api/admin/employees');
      els.fEmployee.innerHTML = '';
      var all = admin.el('option', null, i18n.t('admin.allEmployees'));
      all.value = '';
      els.fEmployee.appendChild(all);
      employees.employees.forEach(function (e) {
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
