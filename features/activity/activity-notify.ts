import { type Activity, finishSentence } from "@/infrastructure/activity/activity-model";

/**
 * The browser notification of a finished job (docs/activity.md): off until
 * the person switches it on in the tray, and shown only while the tab is
 * hidden, since the tray already says it on screen. Its words are the
 * tray's own fixed sentence ("Synthea generator run finished."), never a
 * value or a name. The choice stays in this browser.
 */

const KEY = "twinllm.activity.notify";

export type NotifyChoice = "on" | "off";

/** What the switch can do in this browser. */
export type NotifySupport = "unsupported" | "blocked" | "ask" | "granted";

export const notifySupport = (): NotifySupport => {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  const permission = window.Notification.permission;
  return permission === "denied"
    ? "blocked"
    : permission === "granted"
      ? "granted"
      : "ask";
};

export const readNotifyChoice = (): NotifyChoice => {
  try {
    return window.localStorage.getItem(KEY) === "on" ? "on" : "off";
  } catch {
    return "off";
  }
};

const saveNotifyChoice = (choice: NotifyChoice): void => {
  try {
    window.localStorage.setItem(KEY, choice);
  } catch {
    // Private windows may refuse storage; the switch then lasts this page only.
  }
};

/** Switches notifications on (asking the browser first) or off; returns what holds now. */
export const setNotifyChoice = async (choice: NotifyChoice): Promise<NotifyChoice> => {
  if (choice === "off") {
    saveNotifyChoice("off");
    return "off";
  }
  if (notifySupport() === "unsupported") return "off";
  const permission =
    window.Notification.permission === "default"
      ? await window.Notification.requestPermission()
      : window.Notification.permission;
  const held: NotifyChoice = permission === "granted" ? "on" : "off";
  saveNotifyChoice(held);
  return held;
};

/** Whether this change of a job should raise a notification, from what the page knows. */
export const shouldNotify = (
  activity: Activity,
  page: Readonly<{ choice: NotifyChoice; hidden: boolean; support: NotifySupport }>,
): boolean =>
  activity.state !== "running" &&
  activity.notify &&
  page.choice === "on" &&
  page.hidden &&
  page.support === "granted";

/** Shows it; a click brings the tab forward and opens the result. */
export const showNotification = (activity: Activity): void => {
  try {
    const notification = new window.Notification("TwinLLM", {
      body: finishSentence(activity),
      tag: activity.id,
    });
    notification.onclick = () => {
      window.focus();
      if (activity.href !== null) window.location.assign(activity.href);
      notification.close();
    };
  } catch {
    // Some browsers only allow notifications from a service worker; the tray still shows it.
  }
};
