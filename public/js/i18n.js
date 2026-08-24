/**
 * Bilingual text layer (ไทย / English).
 *
 * All user-visible strings live here, keyed by a dot-path. Markup carries
 * `data-i18n="key"` (text), `data-i18n-placeholder`, or `data-i18n-title`
 * instead of literal text, so adding a third language means adding one
 * dictionary — no template changes.
 *
 * Thai is the default. The chosen language is kept in localStorage, which
 * is a display preference only; no attendance data, credentials, or photos
 * are ever stored client-side.
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'attendance.lang';
  var DEFAULT_LANG = 'th';

  var DICT = {
    th: {
      app: {
        name: 'ระบบลงเวลาพนักงาน',
        shortName: 'ลงเวลาทำงาน',
      },
      lang: { th: 'ไทย', en: 'EN', switchLabel: 'เปลี่ยนภาษา' },
      login: {
        title: 'เข้าสู่ระบบ',
        subtitle: 'กรุณาเข้าสู่ระบบเพื่อลงเวลาทำงาน',
        username: 'ชื่อผู้ใช้',
        usernamePlaceholder: 'เช่น employee001',
        password: 'รหัสผ่าน',
        passwordPlaceholder: 'กรอกรหัสผ่าน',
        submit: 'เข้าสู่ระบบ',
        submitting: 'กำลังเข้าสู่ระบบ...',
        showPassword: 'แสดงรหัสผ่าน',
      },
      dashboard: {
        greeting: 'สวัสดี',
        employeeId: 'รหัสพนักงาน',
        store: 'สาขา',
        currentDate: 'วันที่',
        currentTime: 'เวลาปัจจุบัน (เวลาเซิร์ฟเวอร์)',
        todayStatus: 'สถานะวันนี้',
        checkIn: 'ลงเวลาเข้างาน',
        checkOut: 'ลงเวลาออกงาน',
        history: 'ประวัติการลงเวลา',
        logout: 'ออกจากระบบ',
        summary: 'สรุปวันนี้',
        checkInTime: 'เวลาเข้างาน',
        checkOutTime: 'เวลาออกงาน',
        workingHours: 'ชั่วโมงทำงาน',
        completeMessage: 'คุณลงเวลาครบแล้วสำหรับวันนี้',
        noStore: 'ยังไม่ได้กำหนดสาขา กรุณาติดต่อผู้ดูแลระบบ',
        gpsOn: 'ต้องยืนยันตำแหน่ง GPS',
        gpsOff: 'ไม่ต้องยืนยันตำแหน่ง',
      },
      status: {
        not_checked_in: 'ยังไม่ได้ลงเวลาเข้างาน',
        checked_in: 'ลงเวลาเข้างานแล้ว',
        checked_out: 'ลงเวลาออกงานแล้ว',
      },
      camera: {
        titleCheckIn: 'ถ่ายรูปเพื่อยืนยันการเข้างาน',
        titleCheckOut: 'ถ่ายรูปเพื่อยืนยันการออกงาน',
        instruction: 'ถ่ายเซลฟี่ให้เห็นหน้าร้านอยู่ในภาพด้วย',
        starting: 'กำลังเปิดกล้อง...',
        capture: 'ถ่ายรูป',
        retake: 'ถ่ายใหม่',
        confirm: 'ยืนยัน',
        submitting: 'กำลังบันทึก...',
        cancel: 'ยกเลิก',
        switchCamera: 'สลับกล้อง',
        gettingLocation: 'กำลังตรวจสอบตำแหน่ง...',
        locationOk: 'ตรวจสอบตำแหน่งแล้ว',
        distanceAway: 'ห่างจากสาขา {distance} เมตร',
        photoNotice: 'รูปภาพใช้เพื่อยืนยันเท่านั้น และจะถูกลบทันทีหลังตรวจสอบ',
      },
      confirm: {
        title: 'บันทึกเวลาเรียบร้อย',
        employee: 'พนักงาน',
        employeeId: 'รหัสพนักงาน',
        action: 'ประเภท',
        actionCheckIn: 'ลงเวลาเข้างาน',
        actionCheckOut: 'ลงเวลาออกงาน',
        date: 'วันที่',
        time: 'เวลา',
        store: 'สาขา',
        location: 'ตำแหน่ง',
        locationVerified: 'ยืนยันแล้ว',
        locationNotRequired: 'ไม่ต้องยืนยัน',
        photo: 'รูปภาพ',
        photoDeleted: 'รูปภาพถูกลบออกจากระบบแล้ว',
        backToDashboard: 'กลับหน้าหลัก',
      },
      verification: {
        passed: 'ยืนยันแล้ว',
        failed: 'ยืนยันไม่สำเร็จ',
        manual_unverified: 'รอตรวจสอบโดยผู้ดูแล',
        error: 'ตรวจสอบไม่ได้',
        none: '-',
      },
      history: {
        title: 'ประวัติการลงเวลา',
        month: 'เดือน',
        thisMonth: 'เดือนนี้',
        lastMonth: 'เดือนที่แล้ว',
        from: 'ตั้งแต่วันที่',
        to: 'ถึงวันที่',
        apply: 'ค้นหา',
        date: 'วันที่',
        checkIn: 'เข้างาน',
        checkOut: 'ออกงาน',
        hours: 'ชั่วโมง',
        empty: 'ไม่พบข้อมูลการลงเวลา',
        totalDays: 'จำนวนวัน',
        totalHours: 'รวมชั่วโมงทำงาน',
        back: 'กลับ',
      },
      admin: {
        title: 'ระบบผู้ดูแล',
        dashboard: 'ภาพรวม',
        employees: 'พนักงาน',
        stores: 'สาขา',
        attendance: 'การลงเวลา',
        reports: 'รายงาน',
        logout: 'ออกจากระบบ',
        employeesToday: 'พนักงานทั้งหมด',
        checkedIn: 'กำลังทำงาน',
        checkedOut: 'ออกงานแล้ว',
        notCheckedIn: 'ยังไม่เข้างาน',
        todayAttendance: 'การลงเวลาวันนี้',
        employeeCode: 'รหัสพนักงาน',
        employeeName: 'ชื่อพนักงาน',
        store: 'สาขา',
        checkInCol: 'เวลาเข้า',
        checkOutCol: 'เวลาออก',
        workingHours: 'ชั่วโมงทำงาน',
        verification: 'สถานะยืนยัน',
        actions: 'จัดการ',
        filters: 'ตัวกรอง',
        allStores: 'ทุกสาขา',
        allEmployees: 'ทุกคน',
        date: 'วันที่',
        month: 'เดือน',
        search: 'ค้นหา',
        clear: 'ล้าง',
        exportCsv: 'ดาวน์โหลด CSV',
        addEmployee: 'เพิ่มพนักงาน',
        editEmployee: 'แก้ไขพนักงาน',
        addStore: 'เพิ่มสาขา',
        editStore: 'แก้ไขสาขา',
        firstName: 'ชื่อ',
        lastName: 'นามสกุล',
        displayName: 'ชื่อที่แสดง',
        username: 'ชื่อผู้ใช้',
        password: 'รหัสผ่าน',
        newPassword: 'รหัสผ่านใหม่',
        role: 'สิทธิ์',
        roleEmployee: 'พนักงาน',
        roleAdmin: 'ผู้ดูแล',
        roleOwner: 'เจ้าของกิจการ',
        active: 'ใช้งาน',
        inactive: 'ปิดใช้งาน',
        status: 'สถานะ',
        save: 'บันทึก',
        cancel: 'ยกเลิก',
        resetPassword: 'รีเซ็ตรหัสผ่าน',
        activate: 'เปิดใช้งาน',
        deactivate: 'ปิดใช้งาน',
        storeCode: 'รหัสสาขา',
        storeName: 'ชื่อสาขา',
        latitude: 'ละติจูด',
        longitude: 'ลองจิจูด',
        radius: 'รัศมีที่อนุญาต (เมตร)',
        gpsRequired: 'บังคับใช้ GPS',
        edit: 'แก้ไข',
        correct: 'แก้ไขเวลา',
        correctTitle: 'แก้ไขข้อมูลการลงเวลา',
        reason: 'เหตุผลในการแก้ไข',
        reasonRequired: 'ต้องระบุเหตุผลในการแก้ไข',
        auditTrail: 'ประวัติการแก้ไข',
        auditField: 'ข้อมูล',
        auditOld: 'ค่าเดิม',
        auditNew: 'ค่าใหม่',
        auditBy: 'แก้ไขโดย',
        auditAt: 'เมื่อ',
        noAudit: 'ยังไม่มีการแก้ไข',
        empty: 'ไม่พบข้อมูล',
        confirmDeactivate: 'ยืนยันการปิดใช้งานพนักงานคนนี้?',
        passwordCopied: 'ตั้งรหัสผ่านใหม่เรียบร้อย',
        saved: 'บันทึกเรียบร้อย',
        reportsTitle: 'รายงานสรุป',
        totalRecords: 'จำนวนรายการ',
        totalHours: 'รวมชั่วโมงทำงาน',
        avgHours: 'เฉลี่ยต่อวัน',
        incomplete: 'ยังไม่ออกงาน',
        exportHint: 'เลือกตัวกรองแล้วดาวน์โหลดเป็นไฟล์ CSV',
        loginAsAdmin: 'บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล',
        noCoords: 'ยังไม่ตั้งพิกัด',
      },
      errors: {
        INVALID_CREDENTIALS: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง',
        ACCOUNT_INACTIVE: 'บัญชีพนักงานของคุณถูกปิดใช้งาน',
        NOT_AUTHENTICATED: 'กรุณาเข้าสู่ระบบใหม่',
        FORBIDDEN: 'คุณไม่มีสิทธิ์เข้าถึงส่วนนี้',
        ALREADY_CHECKED_IN: 'คุณลงเวลาเข้างานไปแล้ววันนี้',
        NOT_CHECKED_IN: 'กรุณาลงเวลาเข้างานก่อนลงเวลาออกงาน',
        ALREADY_CHECKED_OUT: 'คุณลงเวลาออกงานไปแล้ว',
        NO_STORE_ASSIGNED: 'ยังไม่ได้กำหนดสาขาให้บัญชีนี้ กรุณาติดต่อผู้ดูแลระบบ',
        STORE_INACTIVE: 'สาขานี้ถูกปิดใช้งาน',
        LOCATION_REQUIRED: 'จำเป็นต้องอนุญาตให้เข้าถึงตำแหน่ง',
        OUTSIDE_ALLOWED_AREA: 'คุณอยู่นอกพื้นที่ที่อนุญาตให้ลงเวลา',
        STORE_LOCATION_NOT_SET: 'สาขานี้ยังไม่ได้ตั้งค่าพิกัด กรุณาติดต่อผู้ดูแลระบบ',
        PHOTO_REQUIRED: 'จำเป็นต้องถ่ายรูปเพื่อยืนยัน',
        PHOTO_VERIFICATION_FAILED: 'ไม่สามารถยืนยันรูปภาพได้ กรุณาถ่ายใหม่',
        PHOTO_TOO_LARGE: 'ไฟล์รูปภาพมีขนาดใหญ่เกินไป',
        VALIDATION_ERROR: 'ข้อมูลที่กรอกไม่ถูกต้อง',
        NOT_FOUND: 'ไม่พบข้อมูลที่ต้องการ',
        DUPLICATE_EMPLOYEE_CODE: 'รหัสพนักงานนี้ถูกใช้แล้ว',
        DUPLICATE_USERNAME: 'ชื่อผู้ใช้นี้ถูกใช้แล้ว',
        DUPLICATE_STORE_CODE: 'รหัสสาขานี้ถูกใช้แล้ว',
        REASON_REQUIRED: 'กรุณาระบุเหตุผล',
        OWNER_ONLY: 'เฉพาะเจ้าของกิจการเท่านั้นที่ทำรายการนี้ได้',
        OWNER_PROTECTED: 'เฉพาะเจ้าของกิจการเท่านั้นที่แก้ไขบัญชีเจ้าของได้',
        RATE_LIMITED: 'พยายามหลายครั้งเกินไป กรุณารอสักครู่',
        INVALID_CSRF: 'เซสชันหมดอายุ กรุณาลองใหม่อีกครั้ง',
        INTERNAL_ERROR: 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง',
        CAMERA_PERMISSION: 'จำเป็นต้องอนุญาตให้เข้าถึงกล้อง',
        CAMERA_UNAVAILABLE: 'ไม่พบกล้องบนอุปกรณ์นี้',
        CAMERA_INSECURE: 'กล้องใช้งานได้เฉพาะบน HTTPS เท่านั้น',
        LOCATION_DENIED: 'คุณปฏิเสธการเข้าถึงตำแหน่ง จึงไม่สามารถลงเวลาได้',
        LOCATION_UNAVAILABLE: 'ไม่สามารถระบุตำแหน่งได้ กรุณาลองใหม่กลางแจ้ง',
        LOCATION_TIMEOUT: 'ระบุตำแหน่งใช้เวลานานเกินไป กรุณาลองใหม่',
        NETWORK: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ',
      },
      common: {
        loading: 'กำลังโหลด...',
        yes: 'ใช่',
        no: 'ไม่',
        close: 'ปิด',
        retry: 'ลองใหม่',
      },
    },

    en: {
      app: {
        name: 'Employee Attendance System',
        shortName: 'Attendance',
      },
      lang: { th: 'ไทย', en: 'EN', switchLabel: 'Change language' },
      login: {
        title: 'Sign In',
        subtitle: 'Sign in to record your attendance',
        username: 'Username',
        usernamePlaceholder: 'e.g. employee001',
        password: 'Password',
        passwordPlaceholder: 'Enter your password',
        submit: 'Sign In',
        submitting: 'Signing in...',
        showPassword: 'Show password',
      },
      dashboard: {
        greeting: 'Hello',
        employeeId: 'Employee ID',
        store: 'Store',
        currentDate: 'Date',
        currentTime: 'Current time (server)',
        todayStatus: "Today's Status",
        checkIn: 'Check In',
        checkOut: 'Check Out',
        history: 'Attendance History',
        logout: 'Log Out',
        summary: "Today's Summary",
        checkInTime: 'Check In',
        checkOutTime: 'Check Out',
        workingHours: 'Working Hours',
        completeMessage: 'You have completed your attendance for today',
        noStore: 'No store assigned. Please contact an administrator.',
        gpsOn: 'GPS verification required',
        gpsOff: 'GPS verification not required',
      },
      status: {
        not_checked_in: 'NOT CHECKED IN',
        checked_in: 'CHECKED IN',
        checked_out: 'CHECKED OUT',
      },
      camera: {
        titleCheckIn: 'Take a photo to confirm check in',
        titleCheckOut: 'Take a photo to confirm check out',
        instruction: 'Take a selfie with the storefront visible behind you',
        starting: 'Starting camera...',
        capture: 'Capture',
        retake: 'Retake',
        confirm: 'Confirm',
        submitting: 'Saving...',
        cancel: 'Cancel',
        switchCamera: 'Switch camera',
        gettingLocation: 'Checking your location...',
        locationOk: 'Location verified',
        distanceAway: '{distance} m from the store',
        photoNotice: 'The photo is used for verification only and is deleted immediately afterwards',
      },
      confirm: {
        title: 'Attendance Recorded',
        employee: 'Employee',
        employeeId: 'Employee ID',
        action: 'Action',
        actionCheckIn: 'CHECK IN',
        actionCheckOut: 'CHECK OUT',
        date: 'Date',
        time: 'Time',
        store: 'Store',
        location: 'Location',
        locationVerified: 'Verified',
        locationNotRequired: 'Not required',
        photo: 'Photo',
        photoDeleted: 'The photo has been deleted from the system',
        backToDashboard: 'Back to Dashboard',
      },
      verification: {
        passed: 'Verified',
        failed: 'Verification failed',
        manual_unverified: 'Pending manual review',
        error: 'Could not verify',
        none: '-',
      },
      history: {
        title: 'Attendance History',
        month: 'Month',
        thisMonth: 'This month',
        lastMonth: 'Last month',
        from: 'From',
        to: 'To',
        apply: 'Search',
        date: 'Date',
        checkIn: 'Check In',
        checkOut: 'Check Out',
        hours: 'Hours',
        empty: 'No attendance records found',
        totalDays: 'Days',
        totalHours: 'Total hours',
        back: 'Back',
      },
      admin: {
        title: 'Admin Console',
        dashboard: 'Dashboard',
        employees: 'Employees',
        stores: 'Stores',
        attendance: 'Attendance',
        reports: 'Reports',
        logout: 'Log Out',
        employeesToday: 'Employees',
        checkedIn: 'Checked In',
        checkedOut: 'Checked Out',
        notCheckedIn: 'Not Checked In',
        todayAttendance: "Today's Attendance",
        employeeCode: 'Employee ID',
        employeeName: 'Employee Name',
        store: 'Store',
        checkInCol: 'Check In',
        checkOutCol: 'Check Out',
        workingHours: 'Working Hours',
        verification: 'Verification',
        actions: 'Actions',
        filters: 'Filters',
        allStores: 'All stores',
        allEmployees: 'All employees',
        date: 'Date',
        month: 'Month',
        search: 'Search',
        clear: 'Clear',
        exportCsv: 'Export CSV',
        addEmployee: 'Add Employee',
        editEmployee: 'Edit Employee',
        addStore: 'Add Store',
        editStore: 'Edit Store',
        firstName: 'First name',
        lastName: 'Last name',
        displayName: 'Display name',
        username: 'Username',
        password: 'Password',
        newPassword: 'New password',
        role: 'Role',
        roleEmployee: 'Employee',
        roleAdmin: 'Admin',
        roleOwner: 'Owner',
        active: 'Active',
        inactive: 'Inactive',
        status: 'Status',
        save: 'Save',
        cancel: 'Cancel',
        resetPassword: 'Reset password',
        activate: 'Activate',
        deactivate: 'Deactivate',
        storeCode: 'Store code',
        storeName: 'Store name',
        latitude: 'Latitude',
        longitude: 'Longitude',
        radius: 'Allowed radius (metres)',
        gpsRequired: 'Require GPS',
        edit: 'Edit',
        correct: 'Correct',
        correctTitle: 'Correct Attendance Record',
        reason: 'Reason for correction',
        reasonRequired: 'A reason is required for any correction',
        auditTrail: 'Correction history',
        auditField: 'Field',
        auditOld: 'Old value',
        auditNew: 'New value',
        auditBy: 'Changed by',
        auditAt: 'Changed at',
        noAudit: 'No corrections yet',
        empty: 'No records found',
        confirmDeactivate: 'Deactivate this employee?',
        passwordCopied: 'Password has been reset',
        saved: 'Saved successfully',
        reportsTitle: 'Reports',
        totalRecords: 'Records',
        totalHours: 'Total hours',
        avgHours: 'Average per day',
        incomplete: 'Still checked in',
        exportHint: 'Choose your filters, then download the results as CSV',
        loginAsAdmin: 'This account does not have administrator access',
        noCoords: 'No coordinates set',
      },
      errors: {
        INVALID_CREDENTIALS: 'Invalid username or password.',
        ACCOUNT_INACTIVE: 'Your employee account is inactive.',
        NOT_AUTHENTICATED: 'Please sign in again.',
        FORBIDDEN: 'You do not have permission to access this section.',
        ALREADY_CHECKED_IN: 'You have already checked in today.',
        NOT_CHECKED_IN: 'You must check in before checking out.',
        ALREADY_CHECKED_OUT: 'You have already checked out.',
        NO_STORE_ASSIGNED: 'No store is assigned to this account. Please contact an administrator.',
        STORE_INACTIVE: 'This store is not active.',
        LOCATION_REQUIRED: 'Location permission is required.',
        OUTSIDE_ALLOWED_AREA: 'You are outside the allowed attendance area.',
        STORE_LOCATION_NOT_SET: 'This store has no coordinates configured. Please contact an administrator.',
        PHOTO_REQUIRED: 'An attendance photo is required.',
        PHOTO_VERIFICATION_FAILED: 'Unable to verify attendance photo. Please take another one.',
        PHOTO_TOO_LARGE: 'The photo is too large.',
        VALIDATION_ERROR: 'Some of the information entered is invalid.',
        NOT_FOUND: 'The requested record was not found.',
        DUPLICATE_EMPLOYEE_CODE: 'That employee ID is already in use.',
        DUPLICATE_USERNAME: 'That username is already in use.',
        DUPLICATE_STORE_CODE: 'That store code is already in use.',
        REASON_REQUIRED: 'Please provide a reason.',
        OWNER_ONLY: 'Only the owner can perform this action.',
        OWNER_PROTECTED: 'Only the owner can manage the owner account.',
        RATE_LIMITED: 'Too many attempts. Please wait and try again.',
        INVALID_CSRF: 'Your session expired. Please try again.',
        INTERNAL_ERROR: 'Something went wrong. Please try again.',
        CAMERA_PERMISSION: 'Camera permission is required.',
        CAMERA_UNAVAILABLE: 'No camera was found on this device.',
        CAMERA_INSECURE: 'The camera is only available over HTTPS.',
        LOCATION_DENIED: 'Location access was denied, so attendance cannot be recorded.',
        LOCATION_UNAVAILABLE: 'Your location could not be determined. Try again outdoors.',
        LOCATION_TIMEOUT: 'Getting your location took too long. Please try again.',
        NETWORK: 'Could not reach the server.',
      },
      common: {
        loading: 'Loading...',
        yes: 'Yes',
        no: 'No',
        close: 'Close',
        retry: 'Retry',
      },
    },
  };

  var current = DEFAULT_LANG;
  try {
    var saved = localStorage.getItem(STORAGE_KEY);
    if (saved && DICT[saved]) current = saved;
  } catch (e) {
    /* private mode — fall back to the default language */
  }

  function lookup(lang, key) {
    var parts = key.split('.');
    var node = DICT[lang];
    for (var i = 0; i < parts.length; i++) {
      if (node === undefined || node === null) return undefined;
      node = node[parts[i]];
    }
    return typeof node === 'string' ? node : undefined;
  }

  /** Translate a key, with optional {placeholder} substitution. */
  function t(key, vars) {
    var text = lookup(current, key);
    if (text === undefined) text = lookup(DEFAULT_LANG, key);
    if (text === undefined) return key;
    if (vars) {
      Object.keys(vars).forEach(function (name) {
        text = text.replace(new RegExp('\\{' + name + '\\}', 'g'), vars[name]);
      });
    }
    return text;
  }

  /** Translate an API error code, falling back to a generic message. */
  function tError(code) {
    var text = lookup(current, 'errors.' + code);
    return text !== undefined ? text : t('errors.INTERNAL_ERROR');
  }

  function getLang() {
    return current;
  }

  function setLang(lang) {
    if (!DICT[lang]) return;
    current = lang;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (e) {
      /* preference simply won't persist */
    }
    apply();
    document.dispatchEvent(new CustomEvent('languagechange', { detail: { lang: lang } }));
  }

  function toggle() {
    setLang(current === 'th' ? 'en' : 'th');
  }

  /** Rewrites every data-i18n* binding in the document. */
  function apply(root) {
    var scope = root || document;

    scope.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    scope.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
    });
    scope.querySelectorAll('[data-i18n-title]').forEach(function (el) {
      el.setAttribute('title', t(el.getAttribute('data-i18n-title')));
      el.setAttribute('aria-label', t(el.getAttribute('data-i18n-title')));
    });

    document.documentElement.setAttribute('lang', current);
    var titleEl = document.querySelector('title[data-i18n]');
    if (titleEl) document.title = t(titleEl.getAttribute('data-i18n'));
  }

  /** Wires up any [data-lang-toggle] button and applies initial text. */
  function init() {
    apply();
    document.querySelectorAll('[data-lang-toggle]').forEach(function (btn) {
      var render = function () {
        // Show the language the user would switch TO.
        btn.textContent = current === 'th' ? 'EN' : 'ไทย';
      };
      render();
      btn.addEventListener('click', function () {
        toggle();
        render();
      });
      document.addEventListener('languagechange', render);
    });
  }

  global.i18n = { t: t, tError: tError, getLang: getLang, setLang: setLang, toggle: toggle, apply: apply, init: init };
})(window);
