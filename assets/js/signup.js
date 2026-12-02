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
    // 2026-12-02: the form posts to our own API (POST /v1/signup), which checks the
    // Cloudflare Turnstile token on the server and then passes the address to Loops.
    // Turnstile adds the hidden `cf-turnstile-response` input to the form itself.
    const fields = {};
    for (const el of form.querySelectorAll('input[name]')) fields[el.name] = el.value;
    const payload = { email: fields.email || '', token: fields['cf-turnstile-response'] || '', source: fields.source || '' };
    if (touch && 'source' in fields) payload.source = `${fields.source} | ${touch}`;
    status.textContent = COPY.sending;
    button.disabled = true;
    try {
      const res = await fetchFn(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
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
      // A Turnstile token works once. After any answer, ask for a fresh one.
      try { if (!form.hidden && typeof window !== 'undefined' && window.turnstile) window.turnstile.reset(); } catch { /* widget not loaded */ }
    }
  });
}

if (typeof document !== 'undefined') {
  const touch = readTouch({ doc: document, win: window, store: window.localStorage });
  for (const form of document.querySelectorAll('form[data-signup]')) wireSignup(form, { touch });
}
