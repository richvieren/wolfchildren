// tests/signup.test.js — the moon-calendar form (docs/loops-signup-form.md):
// posts to Richard's Loops form with the user group, carries his two lines,
// fetches no external font, and handles Loops' three answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signup, LOOPS, COPY, SIGNUP_API, TURNSTILE } from '../src/lib/signup.mjs';
import { wireSignup, readTouch } from '../assets/js/signup.js';
import { createDocument } from './helpers/dom-stub.js';

const html = String(signup({ heading: 'The 2027 moon calendar' }));

test('the form posts to our API, carries the Turnstile widget, and never exposes the Loops address or user group', () => {
  assert.equal(SIGNUP_API, 'https://api.wolfchildren.co/v1/signup');
  assert.ok(html.includes(`action="${SIGNUP_API}"`));
  assert.ok(html.includes(`class="cf-turnstile" data-sitekey="${TURNSTILE.siteKey}"`));
  assert.ok(!html.includes('app.loops.so') && !html.includes('userGroup'), 'the browser form must not name Loops');
  assert.match(html, /name="source" value="wolfchildren\.co homepage"/);
  assert.match(html, /name="email"[^>]*required/);
  assert.equal(LOOPS.formId, 'cmtvjqaud00wt0jyxzp5aaehs');
});

test('the button and the success line are Richard\'s words', () => {
  assert.ok(html.includes('>Send me the calendar</button>'));
  assert.ok(html.includes('Check your inbox. The calendar is on its way.'));
  assert.equal(COPY.button, 'Send me the calendar');
});

test('no external font, stylesheet or script: the Loops embed\'s Google Fonts import is not carried over', () => {
  assert.ok(!/fonts\.googleapis\.com|fonts\.gstatic\.com|@import|<link|<style|<script/.test(html), html);
});

function mounted() {
  const doc = createDocument();
  const section = doc.createElement('section');
  const form = doc.createElement('form');
  form.setAttribute('action', SIGNUP_API); form.action = SIGNUP_API;
  const token = doc.createElement('input'); token.name = 'cf-turnstile-response'; token.value = 'tok123'; token.setAttribute('name', 'cf-turnstile-response');
  const email = doc.createElement('input'); email.name = 'email'; email.value = 'p@example.com'; email.setAttribute('name', 'email');
  const button = doc.createElement('button'); button.type = 'submit'; button.setAttribute('type', 'submit');
  form.append(token, email, button);
  const status = doc.createElement('p'); status.setAttribute('data-signup-status', '');
  const success = doc.createElement('p'); success.setAttribute('data-signup-success', ''); success.hidden = true;
  section.append(form, status, success);
  return { form, status, success, button };
}

test('a 200 {success:true} hides the form and shows the success line', async () => {
  const { form, status, success } = mounted();
  const calls = [];
  wireSignup(form, { fetchFn: async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, json: async () => ({ success: true }) }; } });
  await Promise.all(form.dispatchEvent('submit'));
  assert.equal(calls[0].url, SIGNUP_API);
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0].init.body), { email: 'p@example.com', token: 'tok123', source: '' });
  assert.equal(form.hidden, true);
  assert.equal(success.hidden, false);
  assert.equal(status.textContent, '');
});

test('a 429 and a failure each get a sentence, and the form stays', async () => {
  for (const [res, expected] of [
    [{ ok: false, status: 429, json: async () => ({}) }, /Too many signups/],
    [{ ok: false, status: 400, json: async () => ({ success: false, message: 'Invalid email' }) }, /did not go through/],
  ]) {
    const { form, status, success, button } = mounted();
    wireSignup(form, { fetchFn: async () => res });
    await Promise.all(form.dispatchEvent('submit'));
    assert.match(status.textContent, expected);
    assert.equal(form.hidden, false);
    assert.equal(success.hidden, true);
    assert.equal(button.disabled, false);
  }
});

// First-touch attribution (2026-11-30): the Loops "source" says who sent the person.
function memoryStore() { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; } }; }
const at = (referrer, search = '') => ({ doc: { referrer }, win: { location: { hostname: 'wolfchildren.co', search } }, store: memoryStore() });

test('readTouch records the referrer host only, never the full URL', () => {
  assert.equal(readTouch(at('https://www.threads.com/@someone/post/ABC123?x=1')), 'via threads.com');
});

test('readTouch records utm tags and a direct visit', () => {
  assert.equal(readTouch(at('', '?utm_source=ig&utm_campaign=bio')), 'direct or hidden referrer | utm_source=ig | utm_campaign=bio');
});

test('readTouch ignores a referrer from the site itself', () => {
  assert.equal(readTouch(at('https://wolfchildren.co/portal/')), 'direct or hidden referrer');
});

test('readTouch keeps the FIRST touch: a later visit does not overwrite it', () => {
  const ctx = at('https://news.ycombinator.com/');
  assert.equal(readTouch(ctx), 'via news.ycombinator.com');
  ctx.doc.referrer = 'https://www.google.com/';
  assert.equal(readTouch(ctx), 'via news.ycombinator.com');
});

test('the submitted source carries the touch; a form without a source field is untouched', async () => {
  const withSource = mounted();
  const hidden = createDocument().createElement('input');
  hidden.name = 'source'; hidden.value = 'wolfchildren.co homepage'; hidden.setAttribute('name', 'source');
  withSource.form.append(hidden);
  const calls = [];
  const ok = async (u, init) => { calls.push(init.body); return { ok: true, status: 200, json: async () => ({ success: true }) }; };
  wireSignup(withSource.form, { touch: 'via threads.com', fetchFn: ok });
  await Promise.all(withSource.form.dispatchEvent('submit'));
  assert.equal(JSON.parse(calls[0]).source, 'wolfchildren.co homepage | via threads.com');

  const plain = mounted();
  wireSignup(plain.form, { touch: 'via threads.com', fetchFn: ok });
  await Promise.all(plain.form.dispatchEvent('submit'));
  assert.equal(JSON.parse(calls[1]).source, '');
});
