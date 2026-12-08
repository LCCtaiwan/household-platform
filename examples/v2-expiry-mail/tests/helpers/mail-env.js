const { setup } = require('./fixtures');

function mailEnv(options = {}) {
  const e = setup(options);
  const delivery = { quota: 10, failure: '', mails: [], logs: [] };
  e.context.MailApp = {
    getRemainingDailyQuota: () => delivery.quota,
    sendEmail(mail) {
      if (delivery.failure) throw new Error(delivery.failure);
      delivery.mails.push({ ...mail });
      delivery.quota--;
    }
  };
  e.context.console = {
    log: (...values) => delivery.logs.push(values.join(' ')),
    warn: (...values) => delivery.logs.push(values.join(' ')),
    error: (...values) => delivery.logs.push(values.join(' '))
  };
  return Object.assign(e, { delivery, send: () => e.context.sendExpiryReminder() });
}

module.exports = { mailEnv };
