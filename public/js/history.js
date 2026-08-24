(function () {
  'use strict';

  var els = {
    month: document.getElementById('month'),
    apply: document.getElementById('apply'),
    thisMonth: document.getElementById('this-month'),
    lastMonth: document.getElementById('last-month'),
    rows: document.getElementById('rows'),
    empty: document.getElementById('empty'),
    error: document.getElementById('error'),
    totalDays: document.getElementById('total-days'),
    totalHours: document.getElementById('total-hours'),
  };

  var state = { data: null };

  i18n.init();

  function showError(code) {
    els.error.dataset.code = code;
    els.error.textContent = i18n.tError(code);
    els.error.hidden = false;
  }

  /** Current YYYY-MM in the business timezone, not the device's. */
  function businessMonth(offset) {
    var parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit',
    }).formatToParts(new Date());
    var o = {};
    parts.forEach(function (p) { if (p.type !== 'literal') o[p.type] = p.value; });
    var year = Number(o.year);
    var month = Number(o.month) + (offset || 0);
    while (month < 1) { month += 12; year -= 1; }
    while (month > 12) { month -= 12; year += 1; }
    return year + '-' + String(month).padStart(2, '0');
  }

  function render() {
    var data = state.data;
    els.rows.innerHTML = '';

    if (!data || data.records.length === 0) {
      els.empty.hidden = false;
    } else {
      els.empty.hidden = true;
      data.records.forEach(function (r) {
        var tr = document.createElement('tr');
        [r.attendanceDateDisplay, r.checkInTimeDisplay || '—', r.checkOutTimeDisplay || '—', r.workedDisplay || '—']
          .forEach(function (value, i) {
            var td = document.createElement('td');
            td.textContent = value;
            if (i > 0) td.className = 'mono';
            tr.appendChild(td);
          });
        els.rows.appendChild(tr);
      });
    }

    els.totalDays.textContent = data ? data.summary.days : 0;
    els.totalHours.textContent = data ? data.summary.totalDisplay : '0h 00m';
  }

  document.addEventListener('languagechange', function () {
    render();
    if (!els.error.hidden && els.error.dataset.code) {
      els.error.textContent = i18n.tError(els.error.dataset.code);
    }
  });

  async function load(month) {
    els.error.hidden = true;
    try {
      state.data = await api.history({ month: month });
      render();
    } catch (err) {
      showError(err.code || 'INTERNAL_ERROR');
    }
  }

  els.apply.addEventListener('click', function () { load(els.month.value); });
  els.thisMonth.addEventListener('click', function () {
    els.month.value = businessMonth(0);
    load(els.month.value);
  });
  els.lastMonth.addEventListener('click', function () {
    els.month.value = businessMonth(-1);
    load(els.month.value);
  });

  (async function init() {
    var employee = await api.requireSession();
    if (!employee) return;
    els.month.value = businessMonth(0);
    load(els.month.value);
  })();
})();
