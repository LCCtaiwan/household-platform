// 提供日期、欄位驗證、識別碼與回應格式等共用工具。

function now_() {
  return new Date();
}

function todayTaipei_() {
  return Utilities.formatDate(now_(), 'Asia/Taipei', 'yyyy-MM-dd');
}

function isoNow_() {
  return Utilities.formatDate(now_(), 'Asia/Taipei', 'yyyy-MM-dd\'T\'HH:mm:ssXXX');
}

function toPlain_(value) {
  return JSON.parse(JSON.stringify(value));
}

function newId_(prefix) {
  return prefix + '_' + Utilities.getUuid();
}

function AppError_(code, message, details) {
  this.code = code;
  this.message = message;
  this.details = details;
}

function validation_(field, message, extra) {
  var details = extra || {};
  details.fields = {};
  details.fields[field] = message;
  throw new AppError_('VALIDATION_ERROR', message, details);
}

function text_(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max || 200) : '';
}

function requiredText_(value, field, label) {
  var v = text_(value);

  if (!v) {
    validation_(field, '請填寫' + label);
  }

  return v;
}

function number_(value, field, zero) {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean' ||
    typeof value !== 'number' && typeof value !== 'string') {
    validation_(field, '請填寫有效數量');
  }

  var n = Number(value);

  if (!isFinite(n) || (zero ? n < 0 : n <= 0)) {
    validation_(field, zero ? '數量必須為零或正數' : '數量必須大於零');
  }

  return n;
}

function parseDateStrict_(value, field, optional) {
  if ((value === '' || value == null) && optional) {
    return '';
  }

  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    validation_(field || 'date', '請填寫有效日期（年-月-日）');
  }

  var date = new Date(value + 'T00:00:00Z');

  if (!isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    validation_(field || 'date', '請填寫真實的日曆日期');
  }

  return value;
}

function daysBetween_(from, to) {
  return Math.round((new Date(to + 'T00:00:00Z') - new Date(from + 'T00:00:00Z')) / 86400000);
}

function addDays_(date, days) {
  return new Date(new Date(date + 'T00:00:00Z').getTime() + days * 86400000).toISOString().slice(0,
    10);
}

function addMonthsClamp_(date, months) {
  parseDateStrict_(date);
  var p = date.split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1 + months, 1));
  var last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(p[2], last));
  return d.toISOString().slice(0, 10);
}

function ok_(data, requestId, version, replayed) {
  return toPlain_({
    ok: true,
    data: data == null ? null : data,
    error: null,

    meta: {
      requestId: requestId || null,
      version: version == null ? null : version,
      replayed: !!replayed,
      serverTime: isoNow_()
    }
  });
}

function fail_(error, requestId) {
  var known = error instanceof AppError_;

  if (!known) {
    console.error('Unexpected server error', error);
  }

  var detail = {
    code: known ? error.code : 'INTERNAL_ERROR',
    message: known ? error.message : '操作未完成，請稍後再試，或聯絡管理者'
  };

  if (known && error.details) {
    detail.details = error.details;
  }

  return toPlain_({
    ok: false,
    data: null,
    error: detail,

    meta: {
      requestId: requestId || null,
      version: null,
      replayed: false,
      serverTime: isoNow_()
    }
  });
}

function enum_(value, values, field) {
  if (values.indexOf(value) < 0) {
    validation_(field, '請選擇有效選項');
  }

  return value;
}
