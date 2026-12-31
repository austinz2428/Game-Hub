import { hash } from './common.js';
import { escape } from './mail.js';

// The two pages the Worker makes itself: turning notifications off from an email, and the test inbox.
const page = (title, body, more = '') => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escape(title)} - Game Hub</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/main.css"></head><body class="plain">${body}${more}</body></html>`, {
  headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN' },
});

const KINDS = { beaten: ['mail_beaten', 'when somebody takes your first place'], results: ['mail_results', 'with your daily challenge results'] };

/** The key in an email's "stop" link: made from the player's id, so it needs no storage and opens nothing else. */
export const stopKey = async (userId, kind) => `${userId}-${(await hash(`stop ${kind} ${userId}`)).slice(0, 24)}`;

export async function stopPage(request, env, url) {
  const kind = url.searchParams.get('k'), key = url.searchParams.get('u') || '', userId = key.split('-')[0];
  if (!Object.hasOwn(KINDS, kind) || await stopKey(userId, kind) !== key) return page('Link not found', '<main><h1>This link doesn’t work any more</h1><p>You can choose which emails you get in your account.</p><a class="btn solid" href="/account/#email">Open your account</a></main>');
  const [column, what] = KINDS[kind];
  // Programs that check links open them too, so only the button changes anything
  if (request.method === 'GET') return page('Stop emails', `<main><h1>Stop emails ${what}?</h1><form method="post"><button class="btn solid">Stop these emails</button></form></main>`);
  await env.DB.prepare(`UPDATE users SET ${column} = 0 WHERE id = ?`).bind(userId).run();
  return page('Emails stopped', `<main><h1>Done. No more emails ${what}</h1><p>You can turn them on again in your account.</p><a class="btn solid" href="/">Go to the games</a></main>`);
}

export async function inbox(env) {
  const { results } = await env.DB.prepare('SELECT id, sent, recipient, subject, html FROM outbox ORDER BY id DESC LIMIT 25').all();
  const mails = results.map((m, i) => `<details name="mail"${i ? '' : ' open'}><summary><b>${escape(m.subject)}</b><span>${escape(m.recipient)}</span><time data-t="${m.sent}"></time></summary><iframe title="${escape(m.subject)}" sandbox="allow-same-origin allow-popups allow-top-navigation-by-user-activation" srcdoc="${escape(m.html)}"></iframe></details>`);
  return page('Test inbox', `<main class="mails"><h1>Test inbox</h1><p>Emails the hub would send. This page only exists while the hub runs on your own computer.</p>${mails.join('') || '<p><b>Nothing yet.</b> Ask for a code and it shows up here.</p>'}</main>`, `<script>
const last = ${results[0]?.id ?? 0};
for (const t of document.querySelectorAll('time')) t.textContent = new Date(+t.dataset.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
for (const f of document.querySelectorAll('iframe')) { const fit = () => { f.style.height = f.contentDocument.documentElement.scrollHeight + 'px'; f.contentDocument.querySelectorAll('a').forEach((a) => { a.target = '_top'; }); }; f.addEventListener('load', fit); f.closest('details').addEventListener('toggle', fit); }
setInterval(async () => { const r = await fetch('/api/mail?last', { cache: 'no-store' }).then((r) => r.json()).catch(() => null); if (r && r.last !== last) location.reload(); }, 1500);
</script>`);
}
