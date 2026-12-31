import { Refusal } from './common.js';

const INK = '#17122b';
export const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** One layout for every email: a block of colour with the point of it in large type, then the details. */
function layout({ title, code, lines = [], button, foot = [], colour = '#f7b92f' }) {
  const p = (t, more = '') => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:${INK};${more}">${escape(t)}</p>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(title)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f3eee4;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;border-collapse:separate">
<tr><td style="padding:28px 28px 26px;background:${colour};border-radius:18px 18px 0 0">
<div style="font-size:14px;font-weight:700;color:${INK}">Game Hub</div>
<div style="margin-top:26px;font-size:28px;line-height:1.12;font-weight:800;letter-spacing:-.02em;color:${INK}">${escape(title)}</div>
${code ? `<div style="margin-top:18px;font-size:50px;line-height:1;font-weight:800;letter-spacing:.09em;color:${INK}">${code.slice(0, 3)}&#8202;${code.slice(3)}</div>` : ''}
</td></tr>
<tr><td style="padding:24px 28px 16px;background:#fffdf8;border-radius:0 0 18px 18px">
${lines.map((l) => p(l)).join('')}
${button ? `<p style="margin:20px 0 22px"><a href="${escape(button.url)}" style="display:inline-block;padding:14px 22px;border-radius:11px;background:${INK};color:#fffdf8;font-size:16px;font-weight:700;text-decoration:none">${escape(button.text)}</a></p>` : ''}
</td></tr>
<tr><td style="padding:16px 28px;font-size:13px;line-height:1.5;color:#5d5768">${foot.map((f) => (f.url ? `<a href="${escape(f.url)}" style="color:#5d5768">${escape(f.text)}</a>` : escape(f.text))).join('<br>')}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Whether the hub can send email at all. Without it accounts have a username instead of an address. */
export const canMail = (env) => Boolean(env.MAILBOX || (env.EMAIL && env.MAIL_FROM));

/** Sends an email. On somebody's own computer (MAILBOX is set) it goes into the test inbox at /api/mail instead. */
export async function send(env, to, message) {
  const { subject, title, code, lines = [], button, foot = [], stop } = message;
  const html = layout(message);
  const text = [title, code, ...lines, button && `${button.text}: ${button.url}`, ...foot.map((f) => (f.url ? `${f.text}: ${f.url}` : f.text))].filter(Boolean).join('\n\n');
  if (env.MAILBOX) {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO outbox (sent, recipient, subject, text, html) VALUES (?, ?, ?, ?, ?)').bind(Date.now(), to, subject, text, html),
      env.DB.prepare('DELETE FROM outbox WHERE id <= (SELECT MAX(id) FROM outbox) - 60'),
    ]);
    return;
  }
  if (!canMail(env)) {
    console.error('Email is not set up: MAIL_FROM and the EMAIL binding are needed. See the README.');
    throw new Refusal(503, 'The hub can’t send email right now. Try again later.');
  }
  try {
    await env.EMAIL.send({
      from: { email: env.MAIL_FROM, name: 'Game Hub' }, to, subject, html, text,
      ...(stop && { headers: { 'List-Unsubscribe': `<${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } }),
    });
  } catch (e) {
    console.error('An email was not sent', { code: e.code, why: e.message });
    if (e.code === 'E_RECIPIENT_SUPPRESSED' || e.code === 'E_VALIDATION_ERROR') throw new Refusal(400, 'Email can’t be delivered to that address. Check it, or use another one.');
    throw new Refusal(503, 'The email couldn’t be sent. Try again in a few minutes.');
  }
}

/** Something happened to the account. Always sent, but never holds anything up. */
export const tell = (env, to, subject, lines) => (to && canMail(env) ? send(env, to, {
  subject, title: subject, lines: [...lines, 'If this wasn’t you, sign in, change your password and sign out your other devices.'],
  button: { text: 'Check your account', url: `${env.SITE}/account/#security` }, colour: '#ff8163', foot: [{ text: 'You get this because it’s about the safety of your account.' }],
}).catch((e) => console.error('A notice was not sent', e.message)) : Promise.resolve());

export const sendCode = (env, to, code, why = 'Enter this code to continue') => send(env, to, {
  subject: `${code} is your Game Hub code`, title: why, code, lines: ['It works for 10 minutes, in the browser where you asked for it.'],
  foot: [{ text: 'Didn’t ask for a code? Somebody may have typed your address by mistake. Nothing happens without the code, so don’t pass it on.' }],
});
