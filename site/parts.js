// Small controls with a bit of behaviour, used on the account page and in the account window.
import { COLOURS, INK, PATTERNS, SYMBOLS, badgeOf, drawBadge, partsOf, someBadge } from '../shared/badge.js';
import { SHORTEST, problemWith, strengthOf } from '../shared/password.js';

export const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
export const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
let made = 0;
const newId = (name) => `${name}-${++made}`;

/** A labelled text field with room for what is wrong with it. field.wrong(text) shows or clears that. */
export function field(label, attributes, hint = '') {
  const id = newId('f'), f = el(`<div class="field"><label for="${id}">${label}</label><input id="${id}" ${attributes} aria-describedby="${id}-w">${hint && `<p class="hint">${hint}</p>`}<p class="wrong" id="${id}-w"></p></div>`);
  f.input = f.querySelector('input');
  f.wrong = (text = '') => { f.querySelector('.wrong').textContent = text; f.input.setAttribute('aria-invalid', Boolean(text)); };
  f.input.addEventListener('input', () => f.wrong());
  return f;
}

/** A password field that can be looked at. With known(), what others may know about the player, it also says how good a new one is. */
export function secret(label, known) {
  const f = field(label, `type="password" name="password" autocomplete="${known ? 'new-password' : 'current-password'}" maxlength="128" spellcheck="false" autocapitalize="none"`);
  const box = el('<div class="secret"></div>'), peek = el('<button type="button" aria-pressed="false">Show</button>');
  f.input.replaceWith(box); box.append(f.input, peek);
  peek.onclick = () => { const on = f.input.type === 'password'; f.input.type = on ? 'text' : 'password'; peek.textContent = on ? 'Hide' : 'Show'; peek.setAttribute('aria-pressed', on); f.input.focus(); };
  if (known) {
    const meter = el('<div class="meter" data-n="0"><i></i><i></i><i></i><i></i></div>'), hint = el(`<p class="hint" role="status">At least ${SHORTEST} characters. A few words in a row work well.</p>`), first = hint.textContent;
    box.after(meter, hint);
    f.check = () => {
      const p = f.input.value, n = strengthOf(p, known());
      meter.dataset.n = n;
      const problem = p && problemWith(p, known());
      hint.textContent = !p ? first : problem || ['', '', 'Good enough', 'Strong', 'Very strong'][n];
      return p ? problem : 'Enter a password.';
    };
    f.input.addEventListener('input', f.check);
  }
  return f;
}

/** Six boxes for a code. done(code) runs as soon as the last digit is in. */
export function digits(label, done) {
  const id = newId('d'), d = el(`<div class="field"><label for="${id}">${label}</label><div class="digits"><input id="${id}" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" spellcheck="false" aria-describedby="${id}-w">${'<span aria-hidden="true"></span>'.repeat(6)}</div><p class="wrong" id="${id}-w" role="alert"></p></div>`);
  const input = d.input = d.querySelector('input'), boxes = [...d.querySelectorAll('span')], row = d.querySelector('.digits');
  const paint = () => boxes.forEach((b, i) => { const c = input.value[i] || ''; b.classList.toggle('full', Boolean(c)); b.classList.toggle('now', i === Math.min(5, input.value.length)); b.textContent = c; });
  d.wrong = (text = '') => { d.querySelector('.wrong').textContent = text; row.classList.toggle('bad', Boolean(text)); input.setAttribute('aria-invalid', Boolean(text)); if (text) { input.value = ''; paint(); input.focus(); } };
  input.addEventListener('beforeinput', (e) => { if (e.data && !/\d/.test(e.data)) e.preventDefault(); });
  input.addEventListener('input', () => {
    if (row.classList.contains('bad') && input.value) { row.classList.remove('bad'); d.querySelector('.wrong').textContent = ''; }
    input.value = input.value.replace(/\D/g, '').slice(0, 6); paint();
    if (input.value.length === 6) done(input.value);
  });
  input.addEventListener('paste', (e) => { e.preventDefault(); input.value = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6); input.dispatchEvent(new Event('input')); });
  input.addEventListener('select', () => input.setSelectionRange(input.value.length, input.value.length)); // the caret can't be seen, so it stays at the end
  paint();
  return d;
}

export function toggle(title, hint, on, change) {
  const id = newId('s'), s = el(`<label class="switch"><b>${title}</b>${hint && `<span class="hint" id="${id}">${hint}</span>`}<input type="checkbox" role="switch" ${hint && `aria-describedby="${id}"`}></label>`);
  s.input = s.querySelector('input'); s.input.checked = on;
  s.input.onchange = () => change(s.input.checked, s.input);
  return s;
}

/** Everything a badge is made of. change(badge) runs with every pick. maker.set(badge) shows another one. */
export function badgeMaker(badge, change) {
  const group = newId('b'), m = el('<div class="maker"></div>');
  let now = partsOf(badge) || partsOf('plain.amber.ink.');
  const radio = (kind, value, name, inside) => `<label title="${name}"><span hidden>${name}</span>${inside}<input type="radio" name="${group}-${kind}" value="${value}" aria-label="${name}"></label>`;
  const row = (kind, title, options) => el(`<fieldset data-kind="${kind}"><legend>${title}</legend><div class="pick">${options.join('')}</div></fieldset>`);
  const colour = (c) => `<i style="background:${c === 'ink' ? INK : COLOURS[c]}"></i>`, called = (c) => c[0].toUpperCase() + c.slice(1);
  const mark = field('Letters', 'maxlength="2" autocomplete="off" spellcheck="false" aria-label="Letters"');
  m.append(
    row('a', 'Colour', Object.keys(COLOURS).map((c) => radio('a', c, called(c), colour(c)))),
    row('pattern', 'Pattern', Object.entries(PATTERNS).map(([k, name]) => radio('pattern', k, name, '<b></b>'))),
    row('b', 'Pattern colour', [...Object.keys(COLOURS), 'ink'].map((c) => radio('b', c, called(c), colour(c)))),
    row('mark', 'One or two letters, or a sign', [radio('mark', '', 'Nothing', '<b></b>'), ...Object.entries(SYMBOLS).map(([k, name]) => radio('mark', `*${k}`, name, '<b></b>'))]),
  );
  const marks = el('<div class="marks"></div>'), last = m.lastElementChild;
  marks.append(mark, last.querySelector('.pick')); last.append(marks);
  const paint = () => {
    for (const i of m.querySelectorAll('input[type=radio]')) {
      const kind = i.name.slice(group.length + 1);
      i.checked = i.value === now[kind];
      if (kind === 'b') i.disabled = i.value === now.a || now.pattern === 'plain'; // the same colour twice would hide the pattern
      const b = i.closest('label').querySelector('b, .badge');
      if (b) b.outerHTML = drawBadge(badgeOf(kind === 'pattern' ? { ...now, pattern: i.value, mark: '' } : { pattern: 'plain', a: now.a, b: now.b, mark: i.value }));
    }
    if (m.getRootNode().activeElement !== mark.input) mark.input.value = now.mark[0] === '*' ? '' : now.mark;
  };
  const put = (next) => {
    if (next.a === next.b) next.b = next.a === now.a ? now.b : now.a; // picking the pattern's colour for the background swaps the two
    if (next.a === next.b) next.b = 'ink';
    now = next; paint(); change(badgeOf(now));
  };
  m.addEventListener('change', (e) => { if (e.target.type === 'radio') put({ ...now, [e.target.name.slice(group.length + 1)]: e.target.value }); });
  mark.input.addEventListener('input', () => { const v = [...mark.input.value.toUpperCase()].filter((c) => /[\p{L}\p{N}]/u.test(c)).slice(0, 2).join(''); mark.input.value = v; put({ ...now, mark: v }); });
  m.set = (b) => { now = partsOf(b) || now; paint(); };
  m.shuffle = (name) => { const keep = now.mark; put({ ...partsOf(someBadge((n) => Math.floor(Math.random() * n), name)), mark: keep }); };
  paint();
  return m;
}
