(function () {
  'use strict';

  var state = { employees: [], stores: [], editingId: null, resetId: null, currentUser: null };
  var employeeModal, passwordModal;

  var els = {
    rows: document.getElementById('rows'),
    empty: document.getElementById('empty'),
    search: document.getElementById('f-search'),
    filterStore: document.getElementById('f-store'),
    modalTitle: document.getElementById('modal-title'),
    passwordField: document.getElementById('password-field'),
    form: document.getElementById('employee-form'),
    saveBtn: document.getElementById('save-btn'),
  };

  function field(id) { return document.getElementById(id); }

  function render() {
    els.rows.innerHTML = '';
    els.empty.hidden = state.employees.length > 0;

    state.employees.forEach(function (e) {
      var tr = document.createElement('tr');
      tr.appendChild(admin.cell(e.employeeCode, 'mono'));
      tr.appendChild(admin.cell(e.displayName));
      tr.appendChild(admin.cell(e.username, 'mono'));
      tr.appendChild(admin.cell(e.store ? e.store.storeCode : null, 'mono'));
      tr.appendChild(admin.cell(i18n.t('admin.role' + e.role.charAt(0).toUpperCase() + e.role.slice(1))));

      var statusTd = document.createElement('td');
      statusTd.appendChild(
        admin.badge(e.active ? 'active' : 'inactive', e.active ? 'admin.active' : 'admin.inactive')
      );
      tr.appendChild(statusTd);

      var actions = document.createElement('td');
      var wrap = admin.el('div', 'row gap-8');

      // An admin cannot manage an owner account; the server enforces this
      // too, so this only avoids offering an action that would be refused.
      var manageable = e.role !== 'owner' || state.currentUser.role === 'owner';
      if (!manageable) {
        actions.appendChild(admin.el('span', 'muted small', '—'));
        tr.appendChild(actions);
        els.rows.appendChild(tr);
        return;
      }

      var editBtn = admin.el('button', 'btn btn--secondary btn--sm', i18n.t('admin.edit'));
      editBtn.type = 'button';
      editBtn.addEventListener('click', function () { openEdit(e); });
      wrap.appendChild(editBtn);

      var pwBtn = admin.el('button', 'btn btn--secondary btn--sm', i18n.t('admin.resetPassword'));
      pwBtn.type = 'button';
      pwBtn.addEventListener('click', function () { openReset(e); });
      wrap.appendChild(pwBtn);

      var toggleBtn = admin.el(
        'button',
        'btn btn--sm ' + (e.active ? 'btn--danger' : 'btn--success'),
        i18n.t(e.active ? 'admin.deactivate' : 'admin.activate')
      );
      toggleBtn.type = 'button';
      toggleBtn.addEventListener('click', function () { toggleActive(e); });
      wrap.appendChild(toggleBtn);

      actions.appendChild(wrap);
      tr.appendChild(actions);
      els.rows.appendChild(tr);
    });
  }

  async function load() {
    admin.hideError();
    try {
      var query = admin.qs({ search: els.search.value.trim(), storeId: els.filterStore.value });
      var data = await api.get('/api/admin/employees' + query);
      state.employees = data.employees;
      render();
    } catch (err) {
      admin.showError(err.code || 'INTERNAL_ERROR');
    }
  }

  function openCreate() {
    state.editingId = null;
    els.modalTitle.textContent = i18n.t('admin.addEmployee');
    els.form.reset();
    field('e-code').disabled = false;
    els.passwordField.hidden = false;
    field('e-password').required = true;
    field('e-active').checked = true;
    admin.fillStoreSelect(field('e-store'), state.stores, { includeNone: true });
    employeeModal.open();
  }

  function openEdit(employee) {
    state.editingId = employee.id;
    els.modalTitle.textContent = i18n.t('admin.editEmployee');
    // employee_code is the stable identifier used across attendance
    // records, so it is not editable after creation.
    field('e-code').value = employee.employeeCode;
    field('e-code').disabled = true;
    field('e-first').value = employee.firstName;
    field('e-last').value = employee.lastName;
    field('e-username').value = employee.username;
    field('e-role').value = employee.role;
    field('e-active').checked = employee.active;
    els.passwordField.hidden = true;
    field('e-password').required = false;
    field('e-password').value = '';
    admin.fillStoreSelect(field('e-store'), state.stores, { includeNone: true });
    field('e-store').value = employee.store ? employee.store.id : '';
    employeeModal.open();
  }

  els.form.addEventListener('submit', async function (e) {
    e.preventDefault();
    admin.hideError();
    els.saveBtn.disabled = true;

    var payload = {
      firstName: field('e-first').value.trim(),
      lastName: field('e-last').value.trim(),
      displayName: field('e-first').value.trim() + ' ' + field('e-last').value.trim(),
      username: field('e-username').value.trim(),
      storeId: field('e-store').value ? Number(field('e-store').value) : null,
      role: field('e-role').value,
      active: field('e-active').checked,
    };

    try {
      if (state.editingId) {
        await api.put('/api/admin/employees/' + state.editingId, payload);
      } else {
        payload.employeeCode = field('e-code').value.trim().toUpperCase();
        payload.password = field('e-password').value;
        await api.post('/api/admin/employees', payload);
      }
      employeeModal.close();
      admin.showSuccess('admin.saved');
      await load();
    } catch (err) {
      admin.showError(err.code || 'INTERNAL_ERROR');
    } finally {
      els.saveBtn.disabled = false;
    }
  });

  function openReset(employee) {
    state.resetId = employee.id;
    document.getElementById('pw-target').textContent = employee.employeeCode + ' — ' + employee.displayName;
    document.getElementById('pw-value').value = '';
    passwordModal.open();
  }

  document.getElementById('password-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    admin.hideError();
    try {
      await api.post('/api/admin/employees/' + state.resetId + '/reset-password', {
        password: document.getElementById('pw-value').value,
      });
      passwordModal.close();
      admin.showSuccess('admin.passwordCopied');
    } catch (err) {
      admin.showError(err.code || 'INTERNAL_ERROR');
    }
  });

  async function toggleActive(employee) {
    if (employee.active && !window.confirm(i18n.t('admin.confirmDeactivate'))) return;
    admin.hideError();
    try {
      await api.post('/api/admin/employees/' + employee.id + (employee.active ? '/deactivate' : '/activate'));
      await load();
    } catch (err) {
      admin.showError(err.code || 'INTERNAL_ERROR');
    }
  }

  document.getElementById('add').addEventListener('click', openCreate);
  document.getElementById('apply').addEventListener('click', load);
  els.search.addEventListener('keydown', function (e) { if (e.key === 'Enter') load(); });

  document.addEventListener('languagechange', render);

  admin.init(async function (currentUser) {
    state.currentUser = currentUser;
    employeeModal = admin.modal('employee-modal');
    passwordModal = admin.modal('password-modal');

    // Only an owner may create or assign the owner role.
    if (currentUser.role === 'owner') {
      document.getElementById('role-owner-option').hidden = false;
    }

    try {
      var storeData = await api.get('/api/admin/stores');
      state.stores = storeData.stores;
      admin.fillStoreSelect(els.filterStore, state.stores, { includeAll: true });
    } catch (err) {
      admin.showError(err.code || 'INTERNAL_ERROR');
    }
    await load();
  });
})();
