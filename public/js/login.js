(function () {
  'use strict';

  var form = document.getElementById('login-form');
  var errorBox = document.getElementById('error');
  var submitBtn = document.getElementById('submit');
  var submitText = document.getElementById('submit-text');
  var passwordInput = document.getElementById('password');

  i18n.init();

  document.getElementById('show-password').addEventListener('change', function (e) {
    passwordInput.type = e.target.checked ? 'text' : 'password';
  });

  function showError(code) {
    errorBox.textContent = i18n.tError(code);
    errorBox.hidden = false;
    errorBox.dataset.code = code;
  }

  function clearError() {
    errorBox.hidden = true;
    delete errorBox.dataset.code;
  }

  // Keep a visible error message in sync when the language is switched.
  document.addEventListener('languagechange', function () {
    if (!errorBox.hidden && errorBox.dataset.code) {
      errorBox.textContent = i18n.tError(errorBox.dataset.code);
    }
    submitText.textContent = i18n.t(submitBtn.disabled ? 'login.submitting' : 'login.submit');
  });

  function setLoading(loading) {
    submitBtn.disabled = loading;
    submitText.textContent = i18n.t(loading ? 'login.submitting' : 'login.submit');
  }

  // If a valid session already exists, skip the login screen.
  api.me()
    .then(function (data) {
      window.location.replace(api.homePathFor(data.employee));
    })
    .catch(function () { /* not signed in — stay here */ });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    clearError();

    var username = document.getElementById('username').value.trim();
    var password = passwordInput.value;
    if (!username || !password) {
      showError('VALIDATION_ERROR');
      return;
    }

    setLoading(true);
    try {
      var data = await api.login(username, password);
      window.location.replace(api.homePathFor(data.employee));
    } catch (err) {
      showError(err.code || 'INTERNAL_ERROR');
      setLoading(false);
      passwordInput.value = '';
    }
  });
})();
