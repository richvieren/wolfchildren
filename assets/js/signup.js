// signup.js — posts the moon-calendar form to Loops without leaving the page.
// Contract (Loops custom-form docs, fetched 2026-09-13): POST the form's
// action as application/x-www-form-urlencoded; 200 {success:true}; 400/500
// {success:false, message}; 429 when one IP submits too often. Without this
// script the form still works as a plain POST to Loops, which answers with
// its own page.

const COPY = {
  success: 'Check your inbox. The calendar is on its way.',
  tooMany: 'Too many signups from here just now. Try again in a few minutes.',
  failed: 'That did not go through. Check the address and try again.',
  sending: 'Sending…',
};

// First-touch attribution (Richard, 2026-11-30: 100+ signups in 24 hours and no
// way to see where they came from). The first visit stores where the visitor
// arrived from (referrer host only, never the full URL) and any utm_ tags. At
// submit the result is appended to the form's `source` value, so the Loops
// Audience "Source" column says which site sent the person.
const TOUCH_KEY = 'wc_touch';
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];

export function readTouch({ doc, win, store }) {
  try {
    const saved = store.getItem(TOUCH_KEY);
    if (saved) return saved;
    let host = '';
    try { host = new URL(doc.referrer).hostname.replace(/^www\./, ''); } catch { host = ''; }
    if (host === win.location.hostname.replace(/^www\./, '')) host = '';
    const params = new URLSearchParams(win.location.search);
    const utm = UTM_KEYS.filter((k) => params.get(k)).map((k) => `${k}=${params.get(k).slice(0, 40)}`);
    const touch = [host ? `via ${host}` : 'direct or hidden referrer', ...utm].join(' | ');
    store.setItem(TOUCH_KEY, touch);
    return touch;
  } catch {
    return '';
  }
}

export function wireSignup(form, { fetchFn = fetch, touch = '' } = {}) {
  const status = form.parentNode.querySelector('[data-signup-status]');
  const success = form.parentNode.querySelector('[data-signup-success]');
  const button = form.querySelector('button[type="submit"]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = new URLSearchParams();
    for (const el of form.querySelectorAll('input[name]')) body.set(el.name, el.value);
    if (touch && body.has('source')) body.set('source', `${body.get('source')} | ${touch}`);
    status.textContent = COPY.sending;
    button.disabled = true;
    try {
      const res = await fetchFn(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      let data = {};
      try { data = await res.json(); } catch { data = {}; }
      if (res.ok && data.success) {
        status.textContent = '';
        form.hidden = true;
        success.hidden = false;
      } else if (res.status === 429) {
        status.textContent = COPY.tooMany;
      } else {
        status.textContent = COPY.failed;
      }
    } catch {
      status.textContent = COPY.failed;
    } finally {
      button.disabled = false;
    }
  });
}

if (typeof document !== 'undefined') {
  const touch = readTouch({ doc: document, win: window, store: window.localStorage });
  for (const form of document.querySelectorAll('form[data-signup]')) wireSignup(form, { touch });
}
