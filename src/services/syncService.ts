
import { getDatabase } from "./database";
import { supabase } from "./supabaseClient";

/**
 * MyHub MyDaily Sync Engine
 *
 * SQLite local ID: INTEGER
 * Supabase cloud ID: UUID
 *
 * sync_records maps the local and cloud IDs.
 * Each local database is bound to its first syncing Google account.
 */

export interface MyDailySyncResult {
  uploaded: number;
  downloaded: number;
  deleted: number;
  pending: number;
  lastSyncAt: string;
}

export interface MyDailySyncStatus {
  boundUserId: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  pending: number;
}

interface LocalTask {
  id: number;
  title: string;
  category: string;
  description: string | null;
  due_date: string | null;
  priority: "low" | "medium" | "high";
  completed: number;
  created_at: string;
  updated_at: string;
}

interface CloudTask {
  id: string;
  user_id: string;
  title: string;
  category: string;
  description: string | null;
  due_date: string | null;
  priority: "low" | "medium" | "high";
  completed: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface SyncStateRow {
  active_user_id: string | null;
  bound_user_id: string | null;
  last_sync_at: string | null;
  last_error: string | null;
}

interface SyncMapping {
  local_id: number;
  cloud_id: string;
  user_id: string | null;
}

interface PendingTask {
  local_id: number;
  max_queue_id: number;
}

interface QueueOperation {
  id: number;
  operation: "upsert" | "delete";
}

let activeSync: Promise<MyDailySyncResult> | null = null;

function timestampToIso(value: string): string {
  const trimmed = value.trim();

  const normalized =
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(trimmed)
      ? `${trimmed.replace(" ", "T")}Z`
      : trimmed;

  const date = new Date(normalized);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Timestamp MyHub tidak valid: ${value}`);
  }

  return date.toISOString();
}

function isoToSqliteTimestamp(value: string): string {
  return timestampToIso(value).replace("T", " ").replace("Z", "");
}

function timestampMs(value: string): number {
  return Date.parse(timestampToIso(value));
}

async function getSyncState(): Promise<SyncStateRow> {
  const db = await getDatabase();

  const rows = await db.select<SyncStateRow[]>(
    `SELECT
       active_user_id,
       bound_user_id,
       last_sync_at,
       last_error
     FROM sync_state
     WHERE id = 1`,
  );

  if (!rows[0]) {
    throw new Error(
      "Sync state belum tersedia. Pastikan Migration 8 dan 9 sudah dijalankan.",
    );
  }

  return rows[0];
}

/**
 * Bind local MyHub database to the authenticated account.
 * Existing queue entries from Migration 8 are assigned to this account.
 */
export async function activateSyncUser(userId: string): Promise<void> {
  if (!userId) {
    throw new Error("Supabase user ID tidak tersedia.");
  }

  const db = await getDatabase();
  const state = await getSyncState();

  if (state.bound_user_id && state.bound_user_id !== userId) {
    throw new Error(
      "Database lokal MyHub sudah terhubung ke akun lain. Sinkronisasi diblokir agar data antar akun tidak tercampur.",
    );
  }

  await db.execute(
    `UPDATE sync_state
     SET bound_user_id = COALESCE(bound_user_id, $1),
         active_user_id = $1,
         last_error = NULL
     WHERE id = 1`,
    [userId],
  );

  await db.execute(
    `UPDATE sync_queue
     SET user_id = $1
     WHERE table_name = 'tasks'
       AND user_id IS NULL`,
    [userId],
  );

  await db.execute(
    `UPDATE sync_records
     SET user_id = $1
     WHERE table_name = 'tasks'
       AND user_id IS NULL`,
    [userId],
  );
}

export async function deactivateSyncUser(userId: string): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `UPDATE sync_state
     SET active_user_id = NULL
     WHERE id = 1 AND active_user_id = $1`,
    [userId],
  );
}

export async function getMyDailySyncStatus(): Promise<MyDailySyncStatus> {
  const db = await getDatabase();
  const state = await getSyncState();

  const userId = state.bound_user_id;
  let pending = 0;

  if (userId) {
    const rows = await db.select<Array<{ count: number }>>(
      `SELECT COUNT(*) AS count
       FROM sync_queue
       WHERE table_name = 'tasks'
         AND user_id = $1`,
      [userId],
    );

    pending = Number(rows[0]?.count ?? 0);
  }

  return {
    boundUserId: userId,
    lastSyncAt: state.last_sync_at,
    lastError: state.last_error,
    pending,
  };
}

async function getLocalTask(
  localId: number,
): Promise<LocalTask | null> {
  const db = await getDatabase();

  const rows = await db.select<LocalTask[]>(
    "SELECT * FROM tasks WHERE id = $1 LIMIT 1",
    [localId],
  );

  return rows[0] ?? null;
}

async function getMappingByLocalId(
  localId: number,
): Promise<SyncMapping | null> {
  const db = await getDatabase();

  const rows = await db.select<SyncMapping[]>(
    `SELECT local_id, cloud_id, user_id
     FROM sync_records
     WHERE table_name = 'tasks'
       AND local_id = $1
     LIMIT 1`,
    [localId],
  );

  return rows[0] ?? null;
}

async function getMappingByCloudId(
  cloudId: string,
  userId: string,
): Promise<SyncMapping | null> {
  const db = await getDatabase();

  const rows = await db.select<SyncMapping[]>(
    `SELECT local_id, cloud_id, user_id
     FROM sync_records
     WHERE table_name = 'tasks'
       AND cloud_id = $1
       AND user_id = $2
     LIMIT 1`,
    [cloudId, userId],
  );

  return rows[0] ?? null;
}

async function saveMapping(
  localId: number,
  cloudId: string,
  userId: string,
): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `INSERT INTO sync_records (
       table_name,
       local_id,
       cloud_id,
       user_id,
       synced_at
     )
     VALUES ('tasks', $1, $2, $3, CURRENT_TIMESTAMP)
     ON CONFLICT(table_name, local_id)
     DO UPDATE SET
       cloud_id = excluded.cloud_id,
       user_id = excluded.user_id,
       synced_at = CURRENT_TIMESTAMP`,
    [localId, cloudId, userId],
  );
}

async function clearQueue(
  localId: number,
  userId: string,
  maxQueueId?: number,
): Promise<void> {
  const db = await getDatabase();

  if (typeof maxQueueId === "number") {
    await db.execute(
      `DELETE FROM sync_queue
       WHERE table_name = 'tasks'
         AND local_id = $1
         AND user_id = $2
         AND id <= $3`,
      [localId, userId, maxQueueId],
    );
  } else {
    await db.execute(
      `DELETE FROM sync_queue
       WHERE table_name = 'tasks'
         AND local_id = $1
         AND user_id = $2`,
      [localId, userId],
    );
  }
}

async function setQueueSuppressed(
  suppressed: boolean,
): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `UPDATE sync_state
     SET suppress_queue = $1
     WHERE id = 1`,
    [suppressed ? 1 : 0],
  );
}

/**
 * Apply cloud task to SQLite without generating another sync queue entry.
 */
async function applyCloudTaskToLocal(
  cloudTask: CloudTask,
  userId: string,
  existingLocalId: number | null,
): Promise<number> {
  const db = await getDatabase();

  const createdAt = isoToSqliteTimestamp(cloudTask.created_at);
  const updatedAt = isoToSqliteTimestamp(cloudTask.updated_at);

  let localId = existingLocalId;

  await setQueueSuppressed(true);

  try {
    let localExists = false;

    if (localId !== null) {
      const rows = await db.select<Array<{ id: number }>>(
        "SELECT id FROM tasks WHERE id = $1 LIMIT 1",
        [localId],
      );

      localExists = rows.length > 0;
    }

    if (localId !== null && localExists) {
      await db.execute(
        `UPDATE tasks SET
           title = $1,
           category = $2,
           description = $3,
           due_date = $4,
           priority = $5,
           completed = $6,
           created_at = $7,
           updated_at = $8
         WHERE id = $9`,
        [
          cloudTask.title,
          cloudTask.category,
          cloudTask.description,
          cloudTask.due_date,
          cloudTask.priority,
          cloudTask.completed ? 1 : 0,
          createdAt,
          updatedAt,
          localId,
        ],
      );
    } else {
      await db.execute(
        `INSERT INTO tasks (
           title,
           category,
           description,
           due_date,
           priority,
           completed,
           created_at,
           updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          cloudTask.title,
          cloudTask.category,
          cloudTask.description,
          cloudTask.due_date,
          cloudTask.priority,
          cloudTask.completed ? 1 : 0,
          createdAt,
          updatedAt,
        ],
      );

      const inserted = await db.select<Array<{ id: number }>>(
        "SELECT last_insert_rowid() AS id",
      );

      if (!inserted[0]) {
        throw new Error("Gagal membuat task lokal dari data cloud.");
      }

      localId = inserted[0].id;
    }

    const existingCloudMapping = await getMappingByCloudId(
      cloudTask.id,
      userId,
    );

    if (
      existingCloudMapping &&
      existingCloudMapping.local_id !== localId
    ) {
      await db.execute(
        `UPDATE sync_records
         SET local_id = $1,
             synced_at = CURRENT_TIMESTAMP
         WHERE table_name = 'tasks'
           AND cloud_id = $2
           AND user_id = $3`,
        [localId, cloudTask.id, userId],
      );
    } else {
      await saveMapping(localId, cloudTask.id, userId);
    }
  } finally {
    await setQueueSuppressed(false);
  }

  return localId;
}

async function applyCloudDeleteToLocal(
  localId: number,
  userId: string,
): Promise<void> {
  const db = await getDatabase();

  await setQueueSuppressed(true);

  try {
    await db.execute(
      "DELETE FROM tasks WHERE id = $1",
      [localId],
    );

    await clearQueue(localId, userId);
  } finally {
    await setQueueSuppressed(false);
  }
}

async function clearPendingThrough(
  localId: number,
  userId: string,
  maxQueueId: number,
): Promise<void> {
  await clearQueue(localId, userId, maxQueueId);
}

/**
 * Push pending local tasks to Supabase.
 */
async function pushPendingTasks(
  userId: string,
): Promise<{ uploaded: number; deleted: number }> {
  const db = await getDatabase();

  let uploaded = 0;
  let deleted = 0;

  while (true) {
    const pending = await db.select<PendingTask[]>(
      `SELECT
         local_id,
         MAX(id) AS max_queue_id
       FROM sync_queue
       WHERE table_name = 'tasks'
         AND user_id = $1
       GROUP BY local_id
       ORDER BY MAX(id) ASC
       LIMIT 100`,
      [userId],
    );

    if (pending.length === 0) break;

    for (const item of pending) {
      const queueRows = await db.select<QueueOperation[]>(
        `SELECT id, operation
         FROM sync_queue
         WHERE table_name = 'tasks'
           AND local_id = $1
           AND user_id = $2
           AND id = $3
         LIMIT 1`,
        [item.local_id, userId, item.max_queue_id],
      );

      const operation = queueRows[0]?.operation;

      if (!operation) {
        await clearPendingThrough(
          item.local_id,
          userId,
          item.max_queue_id,
        );

        continue;
      }

      const [localTask, mapping] = await Promise.all([
        getLocalTask(item.local_id),
        getMappingByLocalId(item.local_id),
      ]);

      if (mapping?.user_id && mapping.user_id !== userId) {
        throw new Error(
          "Mapping task ditemukan untuk akun yang berbeda.",
        );
      }

      // Handle delete.
      if (operation === "delete" || !localTask) {
        if (mapping) {
          const { error } = await supabase
            .from("tasks")
            .update({
              deleted_at: new Date().toISOString(),
            })
            .eq("id", mapping.cloud_id)
            .eq("user_id", userId);

          if (error) throw error;

          deleted += 1;
        }

        await clearPendingThrough(
          item.local_id,
          userId,
          item.max_queue_id,
        );

        continue;
      }

      const cloudId = mapping?.cloud_id ?? crypto.randomUUID();

      // Check whether cloud version is newer.
      if (mapping) {
        const { data: cloudTask, error } = await supabase
          .from("tasks")
          .select(
            "id, user_id, title, category, description, due_date, priority, completed, created_at, updated_at, deleted_at",
          )
          .eq("id", cloudId)
          .eq("user_id", userId)
          .maybeSingle();

        if (error) throw error;

        if (
          cloudTask &&
          timestampMs(cloudTask.updated_at) >
            timestampMs(localTask.updated_at)
        ) {
          if (cloudTask.deleted_at) {
            await applyCloudDeleteToLocal(
              item.local_id,
              userId,
            );
          } else {
            await applyCloudTaskToLocal(
              cloudTask as CloudTask,
              userId,
              item.local_id,
            );
          }

          await clearPendingThrough(
            item.local_id,
            userId,
            item.max_queue_id,
          );

          continue;
        }
      }

      const payload: CloudTask = {
        id: cloudId,
        user_id: userId,
        title: localTask.title,
        category: localTask.category,
        description: localTask.description,
        due_date: localTask.due_date,
        priority: localTask.priority,
        completed: localTask.completed === 1,
        created_at: timestampToIso(localTask.created_at),
        updated_at: timestampToIso(localTask.updated_at),
        deleted_at: null,
      };

      const { error: upsertError } = await supabase
        .from("tasks")
        .upsert(payload, { onConflict: "id" });

      if (upsertError) throw upsertError;

      await saveMapping(
        item.local_id,
        cloudId,
        userId,
      );

      await clearPendingThrough(
        item.local_id,
        userId,
        item.max_queue_id,
      );

      uploaded += 1;
    }
  }

  return { uploaded, deleted };
}

/**
 * Fetch cloud tasks with pagination.
 */
async function fetchCloudTasks(
  userId: string,
  since: string | null,
): Promise<CloudTask[]> {
  const pageSize = 500;
  const allTasks: CloudTask[] = [];

  let offset = 0;

  while (true) {
    const response = since
      ? await supabase
          .from("tasks")
          .select(
            "id, user_id, title, category, description, due_date, priority, completed, created_at, updated_at, deleted_at",
          )
          .eq("user_id", userId)
          .gte("updated_at", since)
          .order("updated_at", { ascending: true })
          .range(offset, offset + pageSize - 1)
      : await supabase
          .from("tasks")
          .select(
            "id, user_id, title, category, description, due_date, priority, completed, created_at, updated_at, deleted_at",
          )
          .eq("user_id", userId)
          .order("updated_at", { ascending: true })
          .range(offset, offset + pageSize - 1);

    if (response.error) throw response.error;

    const page = (response.data ?? []) as CloudTask[];

    allTasks.push(...page);

    if (page.length < pageSize) break;

    offset += pageSize;
  }

  return allTasks;
}

/**
 * Pull cloud changes into SQLite.
 */
async function pullCloudTasks(
  userId: string,
  since: string | null,
): Promise<{ downloaded: number; deleted: number }> {
  const cloudTasks = await fetchCloudTasks(userId, since);

  let downloaded = 0;
  let deleted = 0;

  for (const cloudTask of cloudTasks) {
    const mapping = await getMappingByCloudId(
      cloudTask.id,
      userId,
    );

    if (cloudTask.deleted_at) {
      if (!mapping) continue;

      const localTask = await getLocalTask(mapping.local_id);

      if (
        localTask &&
        timestampMs(localTask.updated_at) >
          timestampMs(cloudTask.updated_at)
      ) {
        continue;
      }

      await applyCloudDeleteToLocal(
        mapping.local_id,
        userId,
      );

      deleted += 1;
      continue;
    }

    if (mapping) {
      const localTask = await getLocalTask(mapping.local_id);

      if (
        localTask &&
        timestampMs(localTask.updated_at) >
          timestampMs(cloudTask.updated_at)
      ) {
        continue;
      }

      await applyCloudTaskToLocal(
        cloudTask,
        userId,
        mapping.local_id,
      );

      await clearQueue(mapping.local_id, userId);

      downloaded += 1;
    } else {
      const localId = await applyCloudTaskToLocal(
        cloudTask,
        userId,
        null,
      );

      await clearQueue(localId, userId);

      downloaded += 1;
    }
  }

  return { downloaded, deleted };
}

/**
 * Run the complete MyDaily synchronization cycle.
 */
async function runMyDailySync(): Promise<MyDailySyncResult> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) throw userError;

  if (!user) {
    throw new Error(
      "Login MyHub diperlukan sebelum sinkronisasi.",
    );
  }

  const userId = user.id;
  const db = await getDatabase();

  // Bind the local database to the authenticated user.
  await activateSyncUser(userId);

  // Recover in case a previous sync stopped unexpectedly.
  await setQueueSuppressed(false);

  const state = await getSyncState();
  const since = state.last_sync_at;

  try {
    // Push local changes first.
    const pushed = await pushPendingTasks(userId);

    // Pull cloud changes next.
    const pulled = await pullCloudTasks(userId, since);

    const lastSyncAt = new Date().toISOString();

    await db.execute(
      `UPDATE sync_state
       SET last_sync_at = $1,
           last_error = NULL
       WHERE id = 1`,
      [lastSyncAt],
    );

    const status = await getMyDailySyncStatus();

    return {
      uploaded: pushed.uploaded,
      downloaded: pulled.downloaded,
      deleted: pushed.deleted + pulled.deleted,
      pending: status.pending,
      lastSyncAt,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);

    await db.execute(
      `UPDATE sync_state
       SET last_error = $1
       WHERE id = 1`,
      [message],
    );

    throw error;
  }
}

/**
 * Prevent concurrent sync executions.
 */
export function syncMyDaily(): Promise<MyDailySyncResult> {
  if (!activeSync) {
    activeSync = runMyDailySync().finally(() => {
      activeSync = null;
    });
  }

  return activeSync;
}
