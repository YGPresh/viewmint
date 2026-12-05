// The one consent line every alert signup agrees to, with its
// version. The version is stored on each signup record, so the
// list always knows exactly which words each person accepted.
// If the line ever changes, the version changes with it.

export const SIGNUP_CONSENT_VERSION = "alerts-v2";

export const SIGNUP_CONSENT_LINE =
  "Send me an email when a video grows fast. I can stop any time.";

export const TELEGRAM_ALERTS_URL = "https://t.me/viewmintalerts";

// The soft signup ask (components/AlertsPrompt) remembers two
// things in the visitor's own browser: that it was closed, and
// that the visitor already signed up through any signup form on
// the site. Either one puts the automatic ask away for good in
// that browser. TradeConnect announces each trade connect tap
// on the event name below, the ask's second trigger.
//
// The ask also has a permanent home: the bell in the header
// (components/AlertsBell) announces a manual open on the second
// event name. A manual open always wins over the closed memory,
// because the visitor is asking to see the card; a browser that
// already signed up is shown the settled state instead of the
// form, so nobody is ever asked twice.

export const ALERTS_PROMPT_DISMISSED_KEY = "viewmint-alerts-prompt:dismissed";
export const ALERTS_PROMPT_DONE_KEY = "viewmint-alerts-prompt:done";
export const TRADE_CONNECT_EVENT = "viewmint:trade-connect";
export const ALERTS_PROMPT_OPEN_EVENT = "viewmint:alerts-open";

export function markAlertsPromptDone() {
  try {
    window.localStorage.setItem(ALERTS_PROMPT_DONE_KEY, "1");
  } catch {}
}

export function openAlertsPrompt() {
  try {
    window.dispatchEvent(new Event(ALERTS_PROMPT_OPEN_EVENT));
  } catch {}
}
