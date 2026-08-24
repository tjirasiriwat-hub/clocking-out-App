(function () {
  'use strict';

  var state = { stores: [], editingId: null };
  var storeModal;

  var els = {
    rows: document.getElementById('rows'),
    empty: document.getElementById('empty'),
    form: document.getElementById('store-form'),
    modalTitle: document.getElementById('modal-title'),
    saveBtn: document.getElementById('save-btn'),
  };

  function field(id) { return document.getElementById(id); }

  function render() {
    els.rows.innerHTML = '';
    els.empty.hidden = state.stores.length > 0;

    state.stores.forEach(function (s) {
      var tr = document.createElement('tr');
      tr.appendChild(admin.cell(s.store_code, 'mono'));
      tr.appendChild(admin.cell(s.store_name));
      tr.appendChild(admin.cell(s.latitude === null ? i18n.t('admin.noCoords') : s.latitude, 'mono'));
      tr.appendChild(admin.cell(s.longitude === null ? '—' : s.longitude, 'mono'));
      tr.appendChild(admin.cell(s.allowed_radius_meters, 'mono'));
      tr.appendChild(admin.cell(i18n.t(s.gps_required ? 'common.yes' : 'common.no')));

      var statusTd = document.createElement('td');
      statusTd.appendChild(
        admin.badge(s.active ? 'active' : 'inactive', s.active ? 'admin.active' : 'admin.inactive')
      );
      tr.appendChild(statusTd);

      var actions = document.createElement('td');
      var editBtn = admin.el('button', 'btn btn--secondary btn--sm', i18n.t('admin.edit'));
      editBtn.type = 'button';
      editBtn.addEventListener('click', function () { openEdit(s); });
      actions.appendChild(editBtn);
      tr.appendChild(actions);

      els.rows.appendChild(tr);
    });
  }

  async function load() {
    admin.hideError();
    try {
      var data = await api.get('/api/admin/stores');
      state.stores = data.stores;
      render();
    } catch (err) {
      admin.showError(err.code || 'INTERNAL_ERROR');
    }
  }

  function openCreate() {
    state.editingId = null;
    els.modalTitle.textContent = i18n.t('admin.addStore');
    els.form.reset();
    field('s-code').disabled = false;
    field('s-radius').value = 100;
    field('s-gps').checked = true;
    field('s-active').checked = true;
    storeModal.open();
  }

  function openEdit(store) {
    state.editingId = store.id;
    els.modalTitle.textContent = i18n.t('admin.editStore');
    field('s-code').value = store.store_code;
    field('s-code').disabled = false;
    field('s-name').value = store.store_name;
    field('s-lat').value = store.latitude === null ? '' : store.latitude;
    field('s-lng').value = store.longitude === null ? '' : store.longitude;
    field('s-radius').value = store.allowed_radius_meters;
    field('s-gps').checked = !!store.gps_required;
    field('s-active').checked = !!store.active;
    storeModal.open();
  }

  function numberOrNull(value) {
    var trimmed = String(value).trim();
    return trimmed === '' ? null : Number(trimmed);
  }

  els.form.addEventListener('submit', async function (e) {
    e.preventDefault();
    admin.hideError();
    els.saveBtn.disabled = true;

    var payload = {
      storeCode: field('s-code').value.trim().toUpperCase(),
      storeName: field('s-name').value.trim(),
      latitude: numberOrNull(field('s-lat').value),
      longitude: numberOrNull(field('s-lng').value),
      allowedRadiusMeters: Number(field('s-radius').value),
      gpsRequired: field('s-gps').checked,
      active: field('s-active').checked,
    };

    try {
      if (state.editingId) {
        await api.put('/api/admin/stores/' + state.editingId, payload);
      } else {
        await api.post('/api/admin/stores', payload);
      }
      storeModal.close();
      admin.showSuccess('admin.saved');
      await load();
    } catch (err) {
      admin.showError(err.code || 'INTERNAL_ERROR');
    } finally {
      els.saveBtn.disabled = false;
    }
  });

  document.getElementById('add').addEventListener('click', openCreate);
  document.addEventListener('languagechange', render);

  admin.init(async function () {
    storeModal = admin.modal('store-modal');
    await load();
  });
})();
