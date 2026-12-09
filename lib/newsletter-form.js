// @ts-check
/**
 * What the newsletter form does (components/NewsletterForm.astro, which loads
 * this module). The form's own submit is replaced by a fetch to the Worker
 * (worker/newsletter.ts), which answers {"ok":true} or {"ok":false,"error":…}.
 *
 * - ok: the field and the button go, the notice (confirm with the link in the
 *   mail, look in the spam folder) takes their place and gets the focus, so a
 *   screen reader reads it at once, and Usermaven gets
 *   `newsletter_signup_sent` with the page's language. When the form has the
 *   dialog (`texts.dialogButton`), the notice shows there first, with the
 *   address that was typed, as a modal dialog: its button (or Escape) closes
 *   it, and then the notice in the page gets the focus.
 * - not ok: the status line below the field says why ("invalid": check the
 *   address; anything else, the network included: try again), and the
 *   button works again.
 *
 * The button is off while a request is on its way, so a double click signs
 * up once. The request asks for JSON: the Worker signs up nobody else
 * (worker/newsletter.ts, `fromFormScript`).
 *
 * With Turnstile (the form's `turnstileSiteKey`), its script loads when the
 * visitor first touches the form (lib/turnstile.js). A press of the button
 * waits for the check and sends its token; no token, or the Worker's
 * "challenge", reads the form's `challenge` text and gets a new check. After
 * a sign-up the widget goes.
 */
import { track } from './track.js';
import { turnstileWidget } from './turnstile.js';

for (const form of /** @type {NodeListOf<HTMLFormElement>} */ (document.querySelectorAll('form[data-newsletter]'))) {
  const row = /** @type {HTMLElement | null} */ (form.querySelector('[data-newsletter-row]'));
  const status = /** @type {HTMLElement | null} */ (form.querySelector('[data-newsletter-status]'));
  const sent = /** @type {HTMLElement | null} */ (form.querySelector('[data-newsletter-sent]'));
  const button = /** @type {HTMLButtonElement | null} */ (form.querySelector('button[type="submit"]'));
  const field = /** @type {HTMLInputElement | null} */ (form.querySelector('input[name="email"]'));
  if (!row || !status || !sent || !button) continue;

  const box = /** @type {HTMLElement | null} */ (form.querySelector('[data-newsletter-turnstile]'));
  const siteKey = form.dataset.turnstileSitekey;
  const widget = box && siteKey ? turnstileWidget(box, { siteKey, lang: form.dataset.lang, action: 'newsletter' }) : null;
  if (widget) {
    form.addEventListener('focusin', widget.start, { once: true });
    form.addEventListener('pointerdown', widget.start, { once: true });
  }
  const challenge = form.dataset.challenge ?? form.dataset.failed ?? '';

  const dialog = /** @type {HTMLDialogElement | null} */ (form.querySelector('dialog[data-newsletter-dialog]'));
  const dialogEmail = dialog?.querySelector('[data-newsletter-dialog-email] bdi');
  if (dialog) {
    dialog.querySelector('[data-newsletter-dialog-close]')?.addEventListener('click', () => dialog.close());
    // Closed by its button or by Escape: the notice in the page, which stays, gets the focus.
    dialog.addEventListener('close', () => sent.focus());
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = '';
    const body = new FormData(form);
    if (widget) {
      const token = await widget.token();
      if (!token) {
        status.textContent = challenge;
        widget.reset();
        button.disabled = false;
        return;
      }
      body.set('cf-turnstile-response', token);
    }
    /** @type {{ ok?: boolean, error?: string }} */
    let answer;
    try {
      const res = await fetch(form.action, {
        method: 'POST',
        body,
        headers: { Accept: 'application/json' },
      });
      answer = await res.json();
    } catch {
      answer = { ok: false, error: 'failed' };
    }
    if (answer?.ok) {
      widget?.remove();
      const email = field?.value.trim() ?? '';
      row.hidden = true;
      sent.hidden = false;
      if (dialog && typeof dialog.showModal === 'function') {
        if (dialogEmail) dialogEmail.textContent = email;
        dialog.showModal();
      } else {
        sent.focus();
      }
      track('newsletter_signup_sent', { lang: form.dataset.lang ?? '' });
    } else {
      // A token counts once: the next try needs a new check.
      widget?.reset();
      status.textContent =
        (answer?.error === 'invalid' ? form.dataset.invalid : answer?.error === 'challenge' ? challenge : form.dataset.failed) ?? '';
      button.disabled = false;
    }
  });
}
