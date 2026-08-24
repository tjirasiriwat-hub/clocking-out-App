(function () {
  'use strict';

  var state = { data: null };

  function render() {
    var data = state.data;
    if (!data) return;

    document.getElementById('today').textContent = data.dateDisplay;
    document.getElementById('s-total').textContent = data.totals.employeesToday;
    document.getElementById('s-in').textContent = data.totals.checkedIn;
    document.getElementById('s-out').textContent = data.totals.checkedOut;
    document.getElementById('s-none').textContent = data.totals.notCheckedIn;

    var tbody = document.getElementById('rows');
    tbody.innerHTML = '';
    document.getElementById('empty').hidden = data.records.length > 0;

    data.records.forEach(function (r) {
      var tr = document.createElement('tr');
      tr.appendChild(admin.cell(r.employeeCode, 'mono'));
      tr.appendChild(admin.cell(r.employeeName));
      tr.appendChild(admin.cell(r.storeCode, 'mono'));
      tr.appendChild(admin.cell(r.checkInTimeDisplay, 'mono'));
      tr.appendChild(admin.cell(r.checkOutTimeDisplay, 'mono'));
      tr.appendChild(admin.cell(r.workedDisplay, 'mono'));

      var td = document.createElement('td');
      td.appendChild(admin.badge(r.checkInVerificationStatus));
      tr.appendChild(td);

      tbody.appendChild(tr);
    });
  }

  document.addEventListener('languagechange', render);

  admin.init(async function () {
    try {
      state.data = await api.get('/api/admin/dashboard');
      render();
    } catch (err) {
      admin.showError(err.code || 'INTERNAL_ERROR');
    }
  });
})();
