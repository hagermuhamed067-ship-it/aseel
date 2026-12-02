// Sends the password-reset code (UC-48) by email or SMS.
// Email: any SMTP server (Gmail, Outlook, Zoho, SendGrid, Mailgun, Brevo...) — set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM.
// SMS: Twilio — set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM (a Twilio number or an approved sender name).
// When a channel is not set up, nothing is sent: the code is written to the server log and the result says so,
// so the site still works on a laptop for a demo.

const env = (k) => (process.env[k] || '').trim();
const emailReady = () => !!(env('SMTP_HOST') && env('MAIL_FROM'));
const smsReady = () => !!(env('TWILIO_ACCOUNT_SID') && env('TWILIO_AUTH_TOKEN') && env('TWILIO_FROM'));

// Egyptian mobile numbers are stored as typed (e.g. 01023456789); SMS providers need the international form (+201023456789).
function toE164(phone) {
  const p = String(phone || '').replace(/[\s\-()]/g, '');
  if (p.startsWith('+')) return p;
  if (p.startsWith('00')) return '+' + p.slice(2);
  if (/^01\d{9}$/.test(p)) return '+2' + p;
  return '+' + p;
}

let transport = null;
function mailer() {
  if (!transport) {
    const nodemailer = require('nodemailer');
    const port = Number(env('SMTP_PORT') || 587);
    transport = nodemailer.createTransport({
      host: env('SMTP_HOST'),
      port,
      secure: port === 465,
      auth: env('SMTP_USER') ? { user: env('SMTP_USER'), pass: env('SMTP_PASS') } : undefined,
    });
  }
  return transport;
}

async function sendEmail(to, subject, text, html) {
  await mailer().sendMail({ from: env('MAIL_FROM'), to, subject, text, html });
}

async function sendSms(to, body) {
  const sid = env('TWILIO_ACCOUNT_SID');
  const r = await fetch('https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(sid) + '/Messages.json', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(sid + ':' + env('TWILIO_AUTH_TOKEN')).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: toE164(to), From: env('TWILIO_FROM'), Body: body }),
  });
  if (!r.ok) throw new Error('SMS provider answered ' + r.status + ': ' + (await r.text()).slice(0, 200));
}

// Returns { sent: true } when a provider accepted the message, otherwise { sent: false, reason }.
async function sendResetCode({ channel, to, name, code, minutes }) {
  const first = String(name || '').split(' ')[0] || 'there';
  try {
    if (channel === 'email') {
      if (!emailReady()) return logOnly(channel, to, code, 'email is not set up (SMTP_HOST, MAIL_FROM)');
      const text = `Hello ${first},\n\nYour Aseel password reset code is ${code}.\nIt works once, for ${minutes} minutes.\n\nIf you did not ask for this, you can ignore this email: your password stays the same.\n\nAseel`;
      const html = `<p>Hello ${escapeHtml(first)},</p><p>Your Aseel password reset code is</p><p style="font-size:28px;letter-spacing:6px;font-weight:bold">${code}</p>`
        + `<p>It works once, for ${minutes} minutes.</p><p style="color:#666">If you did not ask for this, you can ignore this email: your password stays the same.</p><p>Aseel</p>`;
      await sendEmail(to, 'Your Aseel reset code: ' + code, text, html);
      return { sent: true };
    }
    if (!smsReady()) return logOnly(channel, to, code, 'SMS is not set up (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM)');
    await sendSms(to, `Aseel: your password reset code is ${code}. It expires in ${minutes} minutes. Do not share it with anyone.`);
    return { sent: true };
  } catch (e) {
    console.error('[notify] could not send the reset code by ' + channel + ':', e.message);
    return { sent: false, reason: 'error' };
  }
}

function logOnly(channel, to, code, why) {
  if (process.env.NODE_ENV !== 'test') console.log(`[notify] ${why}. Reset code for ${channel} ${to}: ${code}`);
  return { sent: false, reason: 'not_configured' };
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// UC-49: a new Contact Us message or damage report is emailed to the Aseel team. "Reply" in the email answers the sender.
// Also texts TEAM_SMS_TO (e.g. 01109667311) when Twilio is set up and that setting is filled in.
async function notifyTeam({ to, name, email, message }) {
  const damage = /^Damaged piece report/.test(message);
  const subject = (damage ? 'Aseel: damaged piece report from ' : 'Aseel: new message from ') + name;
  let sent = false;
  try {
    if (emailReady() && to) {
      const text = `${damage ? 'A buyer reported a damaged piece.' : 'Someone wrote to Aseel through the Contact Us form.'}\n\nName: ${name}\nEmail: ${email}\n\n${message}\n\nYou can also see it in the admin portal: Content & revenue > Contact Us messages.`;
      const html = `<p>${damage ? 'A buyer reported a damaged piece.' : 'Someone wrote to Aseel through the Contact Us form.'}</p>`
        + `<p><strong>Name:</strong> ${escapeHtml(name)}<br><strong>Email:</strong> ${escapeHtml(email)}</p>`
        + `<p style="white-space:pre-wrap;border-left:3px solid #6b7a3a;padding-left:12px">${escapeHtml(message)}</p>`
        + `<p style="color:#666">You can also see it in the admin portal: Content &amp; revenue &gt; Contact Us messages.</p>`;
      await mailer().sendMail({ from: env('MAIL_FROM'), to, replyTo: /@phone\.aseel$/.test(email) ? undefined : email, subject, text, html });
      sent = true;
    }
    if (smsReady() && env('TEAM_SMS_TO')) {
      await sendSms(env('TEAM_SMS_TO'), `${subject}. Open the admin portal to read it.`);
      sent = true;
    }
  } catch (e) {
    console.error('[notify] could not tell the team about a new message:', e.message);
    return { sent: false, reason: 'error' };
  }
  if (!sent && process.env.NODE_ENV !== 'test') console.log(`[notify] email is not set up, so the team was not emailed. ${subject}: ${message.slice(0, 200)}`);
  return sent ? { sent: true } : { sent: false, reason: 'not_configured' };
}

module.exports = { sendResetCode, notifyTeam, emailReady, smsReady, toE164 };
