import { createStore } from "./store";
import { pushToast } from "./uiStore";

type Permission = { display: string };
type Reminder = { id: number; title: string; body: string; channelId: string;
  schedule: { on: { weekday: number; hour: number; minute: number; second: number }; repeats: boolean } };
interface Notifications {
  checkPermissions(): Promise<Permission>;
  requestPermissions(): Promise<Permission>;
  createChannel(options: { id: string; name: string; importance: number }): Promise<void>;
  cancel(options: { notifications: { id: number }[] }): Promise<void>;
  schedule(options: { notifications: Reminder[] }): Promise<unknown>;
}
const cap = (window as unknown as { Capacitor?: {
  isPluginAvailable(name: string): boolean;
  registerPlugin<T>(name: string): T;
} }).Capacitor;
const plugin = cap?.isPluginAvailable?.("LocalNotifications") ? cap.registerPlugin<Notifications>("LocalNotifications") : null;
const fa = ["bazaar", "myket"].includes(import.meta.env.VITE_STORE);
const texts = fa ? [
  "یه مسابقه کوتاه بریم؟ امروز اولین حریفت رو از رینگ بنداز بیرون!",
  "امروز روی زمان‌بندی حمله کار کن. یه جاخالی، بعد یه ضربه!",
  "وسط رینگ رو بگیر و نذار حریفت تو رو به لبه برسونه.",
  "یه دوست رو به دوئل دعوت کن. کی بیشتر توی رینگ می‌مونه؟",
  "یه سر به زمین تمرین بزن و یه حرکت تازه امتحان کن.",
  "امروز صبر کن حریف اول حمله کنه. می‌تونی غافلگیرش کنی؟",
  "برای یه نبرد آخر هفته آماده‌ای؟ بپر توی رینگ!",
] : [
  "Quick match? Knock your first opponent out of the ring today!",
  "Work on your timing. Dodge first, then dash!",
  "Take the center and keep away from the edge.",
  "Invite a friend to a duel. Who can stay in the ring longer?",
  "Try a new move in the training arena.",
  "Let your opponent attack first. Can you surprise them?",
  "Ready for a weekend showdown? Jump into the ring!",
];
const key = "mini-sumo.daily-reminders.v1";
const channelId = "daily-match";
const notifications = texts.map((body, i) => ({
  id: 17001 + i, title: fa ? "مینی سومو" : "Mini Sumo", body, channelId,
  schedule: { on: { weekday: i + 1, hour: 19, minute: 0, second: 0 }, repeats: true },
}));
export const reminders = createStore({ enabled: !!plugin && localStorage.getItem(key) === "on", busy: false });

// Browser alarms live only as long as this tab. Never prompt on page load.
let timer: number | undefined;
const webKey = key + ".web";
function scheduleWeb() {
  window.clearTimeout(timer);
  if (!reminders.get().enabled) return;
  const now = new Date();
  const next = new Date(now);
  next.setHours(19, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  timer = window.setTimeout(() => {
    const current = new Date();
    const day = current.toDateString();
    if (localStorage.getItem(webKey) !== "on") return;
    if (Notification.permission !== "granted") {
      reminders.update({ enabled: false });
      localStorage.setItem(webKey, "off");
      return;
    }
    if (current.getHours() === 19 && localStorage.getItem(webKey + ".last") !== day) {
      const { title, body } = notifications[current.getDay()];
      try {
        new Notification(title, { body, tag: channelId, icon: import.meta.env.BASE_URL + "icons/notification.webp" });
        localStorage.setItem(webKey + ".last", day);
      } catch {
        pushToast(body, "info");
      }
    }
    scheduleWeb();
  }, next.getTime() - now.getTime());
}

async function setWebReminders(enable: boolean) {
  if (enable && (!window.Notification || await Notification.requestPermission() !== "granted")) {
    pushToast(fa ? "اجازه اعلان را در مرورگر فعال کن." : "Allow notifications in your browser settings.", "info");
    return;
  }
  localStorage.setItem(webKey, enable ? "on" : "off");
  reminders.update({ enabled: enable });
  scheduleWeb();
  if (enable) pushToast(fa ? "یادآوری تا وقتی تب بازی باز است فعال می‌ماند." : "Reminders work while this tab is open.", "info");
}

function restoreWeb() {
  reminders.update({ enabled: window.Notification?.permission === "granted" && localStorage.getItem(webKey) === "on" });
  scheduleWeb();
}
if (!plugin) {
  window.addEventListener("storage", event => { if (event.key === webKey) restoreWeb(); });
  restoreWeb();
}

export async function setReminders(enable: boolean, restoring = false) {
  if (reminders.get().busy) return;
  reminders.update({ busy: true });
  try {
    if (!plugin) return await setWebReminders(enable);
    if (enable && (await plugin.checkPermissions()).display !== "granted") {
      if (restoring || (await plugin.requestPermissions()).display !== "granted") {
        enable = false;
        if (!restoring) pushToast(fa ? "اجازه اعلان رو از تنظیمات گوشی فعال کن." : "Allow notifications in Android settings.", "info");
      }
    }
    await plugin.cancel({ notifications: notifications.map(({ id }) => ({ id })) });
    reminders.update({ enabled: false });
    localStorage.setItem(key, "off");
    if (enable) {
      await plugin.createChannel({ id: channelId, name: fa ? "یادآوری مسابقه" : "Match reminders", importance: 3 });
      await plugin.schedule({ notifications });
      localStorage.setItem(key, "on");
      reminders.update({ enabled: true });
    }
  } catch (error) {
    console.warn("Daily reminders", error);
    if (!restoring) pushToast(fa ? "تنظیم یادآوری انجام نشد." : "Could not update reminders.", "info");
  } finally {
    reminders.update({ busy: false });
  }
}

// Start on first mount, before onboarding. Persist the choice even if the prompt is dismissed.
export async function initializeReminders() {
  if (!plugin || reminders.get().busy) return;
  const preference = localStorage.getItem(key);
  if (preference === "on") return setReminders(true, true);
  if (preference !== null) return;
  localStorage.setItem(key, "off");
  await setReminders(true);
}
