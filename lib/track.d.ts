/**
 * A custom event for Usermaven's goals and funnels; does nothing without the `Analytics` loader. Never personal data.
 * `now: true` sends it at once and doesn't wait for the visitor's first input: for a click that leaves the page, or an event that proves a person by itself, such as a purchase.
 */
export function track(event: string, properties?: Record<string, string | number | boolean>, options?: { now?: boolean }): void;
/** Counts this page view now, without waiting for the visitor's first input: for a form that returns to its own page. */
export function startCounting(): void;
