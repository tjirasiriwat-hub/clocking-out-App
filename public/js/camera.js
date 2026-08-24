/**
 * Live camera capture + attendance submission.
 *
 * Privacy rules honoured on the client side:
 *   * The photo is only ever held as a Blob in memory plus one object URL
 *     for the preview. It is never written to localStorage/sessionStorage,
 *     never uploaded anywhere but our own /api/attendance endpoint.
 *   * The object URL is revoked and the blob dereferenced as soon as the
 *     submission finishes or the user retakes.
 *   * There is no file input, so the gallery is not an available shortcut —
 *     the image must come from a live MediaStream.
 */
(function () {
  'use strict';

  var params = new URLSearchParams(window.location.search);
  var action = params.get('action') === 'check-out' ? 'check-out' : 'check-in';

  var els = {
    title: document.getElementById('page-title'),
    video: document.getElementById('video'),
    preview: document.getElementById('preview'),
    loading: document.getElementById('camera-loading'),
    hint: document.getElementById('hint'),
    liveControls: document.getElementById('live-controls'),
    reviewControls: document.getElementById('review-controls'),
    captureBtn: document.getElementById('capture-btn'),
    switchBtn: document.getElementById('switch-btn'),
    retakeBtn: document.getElementById('retake-btn'),
    confirmBtn: document.getElementById('confirm-btn'),
    confirmText: document.getElementById('confirm-text'),
    error: document.getElementById('error'),
    locationStatus: document.getElementById('location-status'),
    captureSection: document.getElementById('capture-section'),
    resultSection: document.getElementById('result-section'),
  };

  var state = {
    stream: null,
    facingMode: 'user', // front camera for selfies, per spec
    blob: null,
    previewUrl: null,
    employee: null,
    submitting: false,
    coords: null,
    gpsRequired: false,
    result: null,
  };

  i18n.init();
  els.title.setAttribute('data-i18n', action === 'check-in' ? 'camera.titleCheckIn' : 'camera.titleCheckOut');
  i18n.apply();

  /* ------------------------------ messaging ------------------------------ */

  function showError(code, extra) {
    els.error.dataset.code = code;
    els.error.dataset.extra = extra ? JSON.stringify(extra) : '';
    els.error.textContent = i18n.tError(code) + (extra && extra.distanceMeters
      ? ' (' + i18n.t('camera.distanceAway', { distance: extra.distanceMeters }) + ')'
      : '');
    els.error.hidden = false;
  }

  function clearError() {
    els.error.hidden = true;
    delete els.error.dataset.code;
  }

  function setLocationStatus(key, vars, kind) {
    els.locationStatus.className = 'alert alert--' + (kind || 'info');
    els.locationStatus.dataset.key = key;
    els.locationStatus.dataset.vars = vars ? JSON.stringify(vars) : '';
    els.locationStatus.textContent = i18n.t(key, vars);
    els.locationStatus.hidden = false;
  }

  document.addEventListener('languagechange', function () {
    if (!els.error.hidden && els.error.dataset.code) {
      var extra = els.error.dataset.extra ? JSON.parse(els.error.dataset.extra) : null;
      showError(els.error.dataset.code, extra);
    }
    if (!els.locationStatus.hidden && els.locationStatus.dataset.key) {
      var vars = els.locationStatus.dataset.vars ? JSON.parse(els.locationStatus.dataset.vars) : null;
      els.locationStatus.textContent = i18n.t(els.locationStatus.dataset.key, vars);
    }
    if (state.result) renderResult(state.result);
    els.confirmText.textContent = i18n.t(state.submitting ? 'camera.submitting' : 'camera.confirm');
  });

  /* -------------------------------- camera ------------------------------- */

  async function startCamera() {
    stopCamera();
    clearError();
    els.loading.hidden = false;
    els.video.hidden = true;

    // getUserMedia requires a secure context (https, or localhost).
    if (!window.isSecureContext) {
      els.loading.hidden = true;
      showError('CAMERA_INSECURE');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      els.loading.hidden = true;
      showError('CAMERA_UNAVAILABLE');
      return;
    }

    try {
      state.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: state.facingMode,
          width: { ideal: 1280 },
          height: { ideal: 1706 },
        },
        audio: false,
      });
      els.video.srcObject = state.stream;
      els.video.classList.toggle('mirrored', state.facingMode === 'user');
      await els.video.play();
      els.loading.hidden = true;
      els.video.hidden = false;
      els.liveControls.hidden = false;
    } catch (err) {
      els.loading.hidden = true;
      if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
        showError('CAMERA_PERMISSION');
      } else if (err && (err.name === 'NotFoundError' || err.name === 'OverconstrainedError')) {
        showError('CAMERA_UNAVAILABLE');
      } else {
        showError('CAMERA_UNAVAILABLE');
      }
    }
  }

  function stopCamera() {
    if (state.stream) {
      state.stream.getTracks().forEach(function (track) { track.stop(); });
      state.stream = null;
    }
    els.video.srcObject = null;
  }

  /** Grabs the current video frame as a JPEG blob. */
  function capture() {
    var video = els.video;
    var width = video.videoWidth;
    var height = video.videoHeight;
    if (!width || !height) return;

    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');
    // Draw unmirrored: the preview is mirrored for the user's comfort, but
    // the stored/verified frame should match reality.
    ctx.drawImage(video, 0, 0, width, height);

    canvas.toBlob(function (blob) {
      if (!blob) return;
      releaseBlob();
      state.blob = blob;
      state.previewUrl = URL.createObjectURL(blob);

      els.preview.src = state.previewUrl;
      els.preview.hidden = false;
      els.video.hidden = true;
      els.hint.hidden = true;
      els.liveControls.hidden = true;
      els.reviewControls.hidden = false;

      // The live stream is no longer needed while reviewing.
      stopCamera();

      // Clear the canvas pixels so the frame isn't left in a detached buffer.
      ctx.clearRect(0, 0, width, height);
      canvas.width = 0;
      canvas.height = 0;
    }, 'image/jpeg', 0.85);
  }

  /** Drops all references to the captured image. */
  function releaseBlob() {
    if (state.previewUrl) {
      URL.revokeObjectURL(state.previewUrl);
      state.previewUrl = null;
    }
    state.blob = null;
    els.preview.removeAttribute('src');
  }

  function retake() {
    releaseBlob();
    els.preview.hidden = true;
    els.hint.hidden = false;
    els.reviewControls.hidden = true;
    clearError();
    startCamera();
  }

  /* ------------------------------- location ------------------------------ */

  function getPosition() {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) {
        reject({ code: 'LOCATION_UNAVAILABLE' });
        return;
      }
      navigator.geolocation.getCurrentPosition(
        function (pos) { resolve(pos.coords); },
        function (err) {
          // Never silently accept attendance — surface why it failed.
          if (err.code === 1) reject({ code: 'LOCATION_DENIED' });
          else if (err.code === 3) reject({ code: 'LOCATION_TIMEOUT' });
          else reject({ code: 'LOCATION_UNAVAILABLE' });
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    });
  }

  /* ------------------------------- submission ---------------------------- */

  function setSubmitting(submitting) {
    state.submitting = submitting;
    // Disabling the button is the client-side guard against double
    // submission; the server's attendance rules are the real authority.
    els.confirmBtn.disabled = submitting;
    els.retakeBtn.disabled = submitting;
    els.confirmText.textContent = i18n.t(submitting ? 'camera.submitting' : 'camera.confirm');
  }

  async function submit() {
    if (state.submitting || !state.blob) return;
    clearError();
    setSubmitting(true);

    try {
      // Collect GPS only when the employee's store requires it.
      if (state.gpsRequired) {
        setLocationStatus('camera.gettingLocation', null, 'info');
        try {
          var coords = await getPosition();
          state.coords = coords;
          setLocationStatus('camera.locationOk', null, 'success');
        } catch (locErr) {
          setLocationStatus('camera.gettingLocation', null, 'info');
          els.locationStatus.hidden = true;
          showError(locErr.code);
          setSubmitting(false);
          return;
        }
      }

      var form = new FormData();
      form.append('photo', state.blob, 'selfie.jpg');
      if (state.coords) {
        form.append('latitude', String(state.coords.latitude));
        form.append('longitude', String(state.coords.longitude));
      }
      // Note: no timestamp and no employee id are sent. The server owns both.

      var result = await api.submitAttendance(action, form);

      // The image has been verified and discarded server-side; drop the
      // client's copy immediately too.
      releaseBlob();

      state.result = result;
      renderResult(result);
      els.captureSection.hidden = true;
      els.resultSection.hidden = false;
      els.locationStatus.hidden = true;
    } catch (err) {
      showError(err.code || 'INTERNAL_ERROR', err.details);
      setSubmitting(false);
      // Rules like ALREADY_CHECKED_IN can't be resolved by retrying, so
      // send the employee back to a correct view of their status.
      if (['ALREADY_CHECKED_IN', 'ALREADY_CHECKED_OUT', 'NOT_CHECKED_IN'].indexOf(err.code) !== -1) {
        els.reviewControls.hidden = true;
        setTimeout(function () { window.location.href = '/dashboard.html'; }, 2500);
      }
    }
  }

  function renderResult(result) {
    var att = result.attendance;
    document.getElementById('r-employee').textContent = state.employee ? state.employee.displayName : '—';
    document.getElementById('r-code').textContent = state.employee ? state.employee.employeeCode : '—';
    document.getElementById('r-action').textContent =
      i18n.t(result.action === 'check_in' ? 'confirm.actionCheckIn' : 'confirm.actionCheckOut');
    document.getElementById('r-date').textContent = att.attendanceDateDisplay;
    document.getElementById('r-time').textContent =
      result.action === 'check_in' ? att.checkInTimeDisplay : att.checkOutTimeDisplay;
    document.getElementById('r-store').textContent = att.storeCode || '—';

    var loc = result.location || {};
    document.getElementById('r-location').textContent =
      loc.required === false ? i18n.t('confirm.locationNotRequired') : i18n.t('confirm.locationVerified');

    var status = (result.verification && result.verification.status) || 'none';
    var photoEl = document.getElementById('r-photo');
    photoEl.className = 'badge badge--' + status;
    photoEl.textContent = i18n.t('verification.' + status);
  }

  /* --------------------------------- init -------------------------------- */

  els.captureBtn.addEventListener('click', capture);
  els.retakeBtn.addEventListener('click', retake);
  els.confirmBtn.addEventListener('click', submit);
  els.switchBtn.addEventListener('click', function () {
    state.facingMode = state.facingMode === 'user' ? 'environment' : 'user';
    startCamera();
  });

  // Release camera and image if the page is hidden or unloaded.
  window.addEventListener('pagehide', function () { stopCamera(); releaseBlob(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden' && !state.blob) stopCamera();
  });

  (async function init() {
    var employee = await api.requireSession();
    if (!employee) return;
    state.employee = employee;

    try {
      var today = await api.today();
      state.gpsRequired = !!(today.store && today.store.gpsRequired);

      // Guard against arriving at the wrong action via a bookmarked URL.
      if (action === 'check-in' && today.status !== 'not_checked_in') {
        showError(today.status === 'checked_out' ? 'ALREADY_CHECKED_OUT' : 'ALREADY_CHECKED_IN');
        setTimeout(function () { window.location.href = '/dashboard.html'; }, 2000);
        return;
      }
      if (action === 'check-out' && today.status !== 'checked_in') {
        showError(today.status === 'checked_out' ? 'ALREADY_CHECKED_OUT' : 'NOT_CHECKED_IN');
        setTimeout(function () { window.location.href = '/dashboard.html'; }, 2000);
        return;
      }
    } catch (err) {
      showError(err.code || 'INTERNAL_ERROR');
      return;
    }

    startCamera();
  })();
})();
