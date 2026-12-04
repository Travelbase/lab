// Notifications by email and Slack.
// Master switch (settings/notifications.enabled) is OFF by default. While no sending service is connected,
// "sending" only writes a line to the outbox ("would send"), so nothing real ever leaves the app.
// Real senders (an email service and a Slack app) need secrets that a lab admin adds as environment variables;
// no key is ever kept in this code.
import { newId } from "./store.mjs";
import * as X from "./domain.mjs";

export const CHANNELS = ["email", "slack"];
export const getSettings = async (store) => ({ enabled: false, ...(await store.get("settings", "notifications")) });
export const connected = () => ({ email: Boolean(process.env.NOTIFY_EMAIL_KEY), slack: Boolean(process.env.NOTIFY_SLACK_TOKEN) });

// to: list of email addresses; by: the person who did it (never notified about their own action)
export async function notify(store, { event, to, by, subject, text, projectId, now }) {
  try {
    const s = await getSettings(store); if (!s.enabled) return;
    const people = [...new Set((to || []).filter((e) => typeof e === "string" && X.isEmail(e) && e !== by))];
    for (const person of people) {
      const prefs = X.cleanPrefs(await store.get("prefs", person));
      for (const channel of CHANNELS) {
        if (!prefs.events[event]?.[channel]) continue;
        // a real sender would go here once connected; until then the line is only recorded
        await store.set("outbox", newId(), { at: now, event, channel, to: person, subject, text, projectId, status: "would send" });
      }
    }
    const rows = (await store.list("outbox")).sort((a, b) => b.at - a.at);
    for (const old of rows.slice(200)) await store.del("outbox", old.id);
  } catch (e) { console.error("notify failed:", e.message); }
}
