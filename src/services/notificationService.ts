import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { getDatabase } from "./database";

const ENABLED_SETTING_KEY = "schedule_notifications_enabled";
const SENT_SETTING_KEY = "schedule_notifications_sent";
const CHECK_INTERVAL_MS = 30_000;
const DELIVERY_GRACE_MS = 3 * 60_000;
const MAX_STORED_SENT_KEYS = 600;

export type ReminderKind = "event" | "deadline" | "task";

export interface ScheduleReminder {
  id: string;
  kind: ReminderKind;
  title: string;
  body: string;
  triggerAt: Date;
}

interface EventRow {
  id: number;
  title: string;
  event_date: string;
  start_time: string | null;
  location: string | null;
}

interface DeadlineRow {
  id: number;
  title: string;
  subject: string;
  due_date: string;
  priority: "low" | "medium" | "high";
  status: "pending" | "completed";
}

interface TaskRow {
  id: number;
  title: string;
  due_date: string | null;
  priority: "low" | "medium" | "high";
  completed: number;
}

let monitorTimer: ReturnType<typeof setInterval> | null = null;

function parseLocalDateTime(dateValue: string, timeValue?: string | null): Date | null {
  const datePart = dateValue.slice(0, 10);
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (!dateMatch) return null;

  const timePart = (timeValue ?? "09:00").slice(0, 5);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timePart);
  if (!timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  const date = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute
  ) {
    return null;
  }

  return date;
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

function addDaysAtNine(dateValue: string, days: number): Date | null {
  const date = parseLocalDateTime(dateValue, "09:00");
  if (!date) return null;
  date.setDate(date.getDate() + days);
  return date;
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

async function getSetting(key: string): Promise<string | null> {
  const db = await getDatabase();
  const rows = await db.select<Array<{ setting_value: string }>>(
    "SELECT setting_value FROM app_settings WHERE setting_key = $1 LIMIT 1",
    [key],
  );
  return rows[0]?.setting_value ?? null;
}

async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDatabase();
  await db.execute(
    `INSERT INTO app_settings (setting_key, setting_value, updated_at)
     VALUES ($1, $2, CURRENT_TIMESTAMP)
     ON CONFLICT(setting_key) DO UPDATE SET
       setting_value = excluded.setting_value,
       updated_at = CURRENT_TIMESTAMP`,
    [key, value],
  );
}

async function getSentKeys(): Promise<Set<string>> {
  const stored = await getSetting(SENT_SETTING_KEY);
  if (!stored) return new Set();

  try {
    const parsed: unknown = JSON.parse(stored);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((value): value is string => typeof value === "string"));
    }
  } catch (error) {
    console.warn("Riwayat notifikasi MyHub tidak dapat dibaca; riwayat akan dibuat ulang.", error);
  }

  return new Set();
}

async function getAllReminders(): Promise<ScheduleReminder[]> {
  const db = await getDatabase();
  const [events, deadlines, tasks] = await Promise.all([
    db.select<EventRow[]>(
      `SELECT id, title, event_date, start_time, location
       FROM events
       WHERE event_date >= date('now', '-1 day')
       ORDER BY event_date ASC, start_time ASC`,
    ),
    db.select<DeadlineRow[]>(
      `SELECT id, title, subject, due_date, priority, status
       FROM deadlines
       WHERE status = 'pending'
         AND due_date >= date('now', '-1 day')
       ORDER BY due_date ASC`,
    ),
    db.select<TaskRow[]>(
      `SELECT id, title, due_date, priority, completed
       FROM tasks
       WHERE completed = 0
         AND due_date IS NOT NULL
         AND due_date <> ''
         AND substr(due_date, 1, 10) >= date('now', '-1 day')
       ORDER BY due_date ASC`,
    ),
  ]);

  const reminders: ScheduleReminder[] = [];

  for (const event of events) {
    const startAt = parseLocalDateTime(event.event_date, event.start_time);
    if (!startAt) continue;

    const locationText = event.location?.trim() ? ` Lokasi: ${event.location.trim()}.` : "";

    if (event.start_time) {
      const beforeAt = addMinutes(startAt, -10);
      reminders.push({
        id: `event:${event.id}:10m:${beforeAt.getTime()}`,
        kind: "event",
        title: `Agenda sebentar lagi: ${event.title}`,
        body: `Agenda dimulai dalam 10 menit, pukul ${formatTime(startAt)}.${locationText}`,
        triggerAt: beforeAt,
      });
      reminders.push({
        id: `event:${event.id}:start:${startAt.getTime()}`,
        kind: "event",
        title: `Agenda dimulai: ${event.title}`,
        body: `Jadwal dimulai sekarang, pukul ${formatTime(startAt)}.${locationText}`,
        triggerAt: startAt,
      });
    } else {
      reminders.push({
        id: `event:${event.id}:today:${startAt.getTime()}`,
        kind: "event",
        title: `Agenda hari ini: ${event.title}`,
        body: `Agenda terjadwal hari ini.${locationText}`,
        triggerAt: startAt,
      });
    }
  }

  for (const deadline of deadlines) {
    const tomorrowAt = addDaysAtNine(deadline.due_date, -1);
    const dueAt = addDaysAtNine(deadline.due_date, 0);
    if (!dueAt) continue;

    if (tomorrowAt) {
      reminders.push({
        id: `deadline:${deadline.id}:tomorrow:${tomorrowAt.getTime()}`,
        kind: "deadline",
        title: `Tenggat besok: ${deadline.title}`,
        body: `${deadline.subject} · Prioritas ${deadline.priority}. Tenggat besok pukul 09.00.`,
        triggerAt: tomorrowAt,
      });
    }

    reminders.push({
      id: `deadline:${deadline.id}:due:${dueAt.getTime()}`,
      kind: "deadline",
      title: `Tenggat hari ini: ${deadline.title}`,
      body: `${deadline.subject} · Prioritas ${deadline.priority}. Periksa dan selesaikan tenggatmu.`,
      triggerAt: dueAt,
    });
  }

  for (const task of tasks) {
    const tomorrowAt = addDaysAtNine(task.due_date ?? "", -1);
    const dueAt = addDaysAtNine(task.due_date ?? "", 0);
    if (!dueAt) continue;

    if (tomorrowAt) {
      reminders.push({
        id: `task:${task.id}:tomorrow:${tomorrowAt.getTime()}`,
        kind: "task",
        title: `Aktivitas besok: ${task.title}`,
        body: `Aktivitas ini jatuh tempo besok. Prioritas ${task.priority}.`,
        triggerAt: tomorrowAt,
      });
    }

    reminders.push({
      id: `task:${task.id}:due:${dueAt.getTime()}`,
      kind: "task",
      title: `Aktivitas jatuh tempo: ${task.title}`,
      body: `Aktivitas belum selesai dan jatuh tempo hari ini. Prioritas ${task.priority}.`,
      triggerAt: dueAt,
    });
  }

  return reminders.sort((a, b) => a.triggerAt.getTime() - b.triggerAt.getTime());
}

export async function areScheduleNotificationsEnabled(): Promise<boolean> {
  return (await getSetting(ENABLED_SETTING_KEY)) === "true";
}

export async function enableScheduleNotifications(): Promise<void> {
  let granted = await isPermissionGranted();
  if (!granted) {
    granted = (await requestPermission()) === "granted";
  }

  if (!granted) {
    throw new Error(
      "Izin notifikasi Windows belum diberikan. Aktifkan izin notifikasi untuk MyHub melalui Windows Settings.",
    );
  }

  await setSetting(ENABLED_SETTING_KEY, "true");
}

export async function disableScheduleNotifications(): Promise<void> {
  await setSetting(ENABLED_SETTING_KEY, "false");
}

export async function getUpcomingScheduleReminders(
  withinDays = 7,
): Promise<ScheduleReminder[]> {
  const now = Date.now();
  const end = now + withinDays * 24 * 60 * 60 * 1000;
  const reminders = await getAllReminders();

  return reminders.filter((reminder) => {
    const time = reminder.triggerAt.getTime();
    return time >= now && time <= end;
  });
}

async function checkAndSendDueReminders(): Promise<void> {
  if (!(await areScheduleNotificationsEnabled())) return;
  if (!(await isPermissionGranted())) return;

  const now = Date.now();
  const reminders = await getAllReminders();
  const sentKeys = await getSentKeys();
  let changed = false;

  for (const reminder of reminders) {
    const difference = now - reminder.triggerAt.getTime();
    if (difference < 0 || difference > DELIVERY_GRACE_MS || sentKeys.has(reminder.id)) {
      continue;
    }

    sendNotification({
      title: reminder.title,
      body: reminder.body,
    });

    sentKeys.add(reminder.id);
    changed = true;
  }

  if (changed) {
    await setSetting(
      SENT_SETTING_KEY,
      JSON.stringify(Array.from(sentKeys).slice(-MAX_STORED_SENT_KEYS)),
    );
  }
}

/**
 * Starts the desktop reminder monitor. Notifications are checked every 30s
 * while MyHub is running; the native Tauri desktop plugin displays Windows toasts.
 * The returned function stops the monitor and should be called on unmount.
 */
export function startScheduleReminderMonitor(
  onError?: (error: unknown) => void,
): () => void {
  if (monitorTimer) {
    return () => undefined;
  }

  let stopped = false;
  let checking = false;

  const check = async () => {
    if (stopped || checking) return;
    checking = true;

    try {
      await checkAndSendDueReminders();
    } catch (error) {
      console.error("Gagal memeriksa pengingat MyHub:", error);
      onError?.(error);
    } finally {
      checking = false;
    }
  };

  void check();
  monitorTimer = setInterval(() => void check(), CHECK_INTERVAL_MS);

  return () => {
    stopped = true;
    if (monitorTimer) {
      clearInterval(monitorTimer);
      monitorTimer = null;
    }
  };
}

export async function sendTestNotification(): Promise<void> {
  let granted = await isPermissionGranted();
  if (!granted) {
    granted = (await requestPermission()) === "granted";
  }

  if (!granted) {
    throw new Error("Izin notifikasi belum diberikan oleh Windows.");
  }

  sendNotification({
    title: "MyHub — Notifikasi aktif",
    body: "Notifikasi desktop MyHub berhasil berfungsi.",
  });
}
