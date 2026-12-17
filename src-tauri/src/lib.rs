
use tauri::Manager;
use tauri_plugin_sql::{Migration, MigrationKind};

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Tauri!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // =========================================================
    // DATABASE MIGRATIONS
    // =========================================================

    let migrations = vec![
        // =====================================================
        // MIGRATION 1: MyDaily
        // =====================================================
        Migration {
            version: 1,
            description: "create_initial_myhub_tables",
            sql: r#"
                CREATE TABLE IF NOT EXISTS tasks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    category TEXT NOT NULL DEFAULT 'Personal',
                    description TEXT,
                    due_date TEXT,
                    priority TEXT NOT NULL DEFAULT 'medium',
                    completed INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE INDEX IF NOT EXISTS idx_tasks_due_date
                ON tasks(due_date);

                CREATE INDEX IF NOT EXISTS idx_tasks_completed
                ON tasks(completed);
            "#,
            kind: MigrationKind::Up,
        },

        // =====================================================
        // MIGRATION 2: Deadlines
        // =====================================================
        Migration {
            version: 2,
            description: "create_deadlines_table",
            sql: r#"
                CREATE TABLE IF NOT EXISTS deadlines (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    subject TEXT NOT NULL DEFAULT 'General',
                    due_date TEXT NOT NULL,
                    priority TEXT NOT NULL DEFAULT 'medium'
                        CHECK (priority IN ('low', 'medium', 'high')),
                    status TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'completed')),
                    description TEXT,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE INDEX IF NOT EXISTS idx_deadlines_due_date
                ON deadlines(due_date);

                CREATE INDEX IF NOT EXISTS idx_deadlines_status
                ON deadlines(status);
            "#,
            kind: MigrationKind::Up,
        },

        // =====================================================
        // MIGRATION 3: Calendar Events
        // =====================================================
        Migration {
            version: 3,
            description: "create_calendar_events_table",
            sql: r#"
                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    category TEXT NOT NULL DEFAULT 'Personal',
                    event_date TEXT NOT NULL,
                    start_time TEXT,
                    end_time TEXT,
                    location TEXT,
                    description TEXT,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE INDEX IF NOT EXISTS idx_events_date
                ON events(event_date);

                CREATE INDEX IF NOT EXISTS idx_events_category
                ON events(category);
            "#,
            kind: MigrationKind::Up,
        },

        // =====================================================
        // MIGRATION 4: SpendNote Transactions
        // =====================================================
        Migration {
            version: 4,
            description: "create_spendnote_transactions_table",
            sql: r#"
                CREATE TABLE IF NOT EXISTS transactions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    amount REAL NOT NULL CHECK (amount > 0),
                    type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
                    category TEXT NOT NULL DEFAULT 'Other',
                    transaction_date TEXT NOT NULL,
                    payment_method TEXT NOT NULL DEFAULT 'Cash',
                    notes TEXT,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE INDEX IF NOT EXISTS idx_transactions_date
                ON transactions(transaction_date);

                CREATE INDEX IF NOT EXISTS idx_transactions_type
                ON transactions(type);

                CREATE INDEX IF NOT EXISTS idx_transactions_category
                ON transactions(category);
            "#,
            kind: MigrationKind::Up,
        },

        // =====================================================
        // MIGRATION 5: QuickVault Items
        // =====================================================
        Migration {
            version: 5,
            description: "create_quickvault_items_table",
            sql: r#"
                CREATE TABLE IF NOT EXISTS quickvault_items (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    kind TEXT NOT NULL DEFAULT 'note'
                        CHECK (kind IN ('note', 'link', 'idea', 'snippet')),
                    category TEXT NOT NULL DEFAULT 'Personal',
                    content TEXT NOT NULL,
                    url TEXT,
                    tags TEXT,
                    is_pinned INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0, 1)),
                    is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE INDEX IF NOT EXISTS idx_quickvault_kind ON quickvault_items(kind);
                CREATE INDEX IF NOT EXISTS idx_quickvault_pinned ON quickvault_items(is_pinned);
                CREATE INDEX IF NOT EXISTS idx_quickvault_archived ON quickvault_items(is_archived);
            "#,
            kind: MigrationKind::Up,
        },

        // =====================================================
        // MIGRATION 6: File Organizer
        // =====================================================
        Migration {
            version: 6,
            description: "create_organized_files_table",
            sql: r#"
                CREATE TABLE IF NOT EXISTS organized_files (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    file_name TEXT NOT NULL,
                    extension TEXT NOT NULL DEFAULT '',
                    mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
                    size_bytes INTEGER NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
                    category TEXT NOT NULL DEFAULT 'Unsorted',
                    notes TEXT,
                    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE INDEX IF NOT EXISTS idx_organized_files_category ON organized_files(category);
                CREATE INDEX IF NOT EXISTS idx_organized_files_name ON organized_files(file_name);
            "#,
            kind: MigrationKind::Up,
        },

        // =====================================================
        // MIGRATION 7: App Settings
        // =====================================================
        Migration {
            version: 7,
            description: "create_app_settings_table",
            sql: r#"
                CREATE TABLE IF NOT EXISTS app_settings (
                    setting_key TEXT PRIMARY KEY,
                    setting_value TEXT NOT NULL,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
            "#,
            kind: MigrationKind::Up,
        },

        // =====================================================
        // MIGRATION 8: CLOUD SYNC FOUNDATION
        // =====================================================
        Migration {
            version: 8,
            description: "create_cloud_sync_foundation",
            sql: r#"
                -- Sync state
                CREATE TABLE IF NOT EXISTS sync_state (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    suppress_queue INTEGER NOT NULL DEFAULT 0
                        CHECK (suppress_queue IN (0, 1)),
                    last_sync_at TEXT,
                    last_error TEXT
                );

                INSERT OR IGNORE INTO sync_state (
                    id,
                    suppress_queue
                ) VALUES (1, 0);

                -- Local ID to Cloud UUID mapping
                CREATE TABLE IF NOT EXISTS sync_records (
                    table_name TEXT NOT NULL,
                    local_id INTEGER NOT NULL,
                    cloud_id TEXT NOT NULL,
                    synced_at TEXT,
                    PRIMARY KEY (table_name, local_id),
                    UNIQUE (table_name, cloud_id)
                );

                -- Pending synchronization queue
                CREATE TABLE IF NOT EXISTS sync_queue (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    table_name TEXT NOT NULL,
                    local_id INTEGER NOT NULL,
                    operation TEXT NOT NULL
                        CHECK (operation IN ('upsert', 'delete')),
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                );

                CREATE INDEX IF NOT EXISTS idx_sync_queue_pending
                ON sync_queue(table_name, id);

                CREATE INDEX IF NOT EXISTS idx_sync_records_cloud
                ON sync_records(table_name, cloud_id);

                -- Task INSERT trigger
                CREATE TRIGGER IF NOT EXISTS trg_tasks_sync_insert
                AFTER INSERT ON tasks
                WHEN COALESCE(
                    (SELECT suppress_queue FROM sync_state WHERE id = 1),
                    0
                ) = 0
                BEGIN
                    INSERT INTO sync_queue (
                        table_name,
                        local_id,
                        operation
                    ) VALUES (
                        'tasks',
                        NEW.id,
                        'upsert'
                    );
                END;

                -- Task UPDATE trigger
                CREATE TRIGGER IF NOT EXISTS trg_tasks_sync_update
                AFTER UPDATE ON tasks
                WHEN COALESCE(
                    (SELECT suppress_queue FROM sync_state WHERE id = 1),
                    0
                ) = 0
                BEGIN
                    INSERT INTO sync_queue (
                        table_name,
                        local_id,
                        operation
                    ) VALUES (
                        'tasks',
                        NEW.id,
                        'upsert'
                    );
                END;

                -- Task DELETE trigger
                CREATE TRIGGER IF NOT EXISTS trg_tasks_sync_delete
                AFTER DELETE ON tasks
                WHEN COALESCE(
                    (SELECT suppress_queue FROM sync_state WHERE id = 1),
                    0
                ) = 0
                BEGIN
                    INSERT INTO sync_queue (
                        table_name,
                        local_id,
                        operation
                    ) VALUES (
                        'tasks',
                        OLD.id,
                        'delete'
                    );
                END;

                -- Queue existing local tasks for initial cloud upload.
                INSERT INTO sync_queue (
                    table_name,
                    local_id,
                    operation
                )
                SELECT
                    'tasks',
                    id,
                    'upsert'
                FROM tasks
                WHERE NOT EXISTS (
                    SELECT 1
                    FROM sync_records
                    WHERE table_name = 'tasks'
                    AND local_id = tasks.id
                );
            "#,
            kind: MigrationKind::Up,
        },

        // =====================================================
        // MIGRATION 9: SYNC ACCOUNT OWNERSHIP
        // Keep Migration 1-8 unchanged.
        // =====================================================
        Migration {
            version: 9,
            description: "add_sync_account_ownership",
            sql: r#"
                ALTER TABLE sync_state ADD COLUMN active_user_id TEXT;
                ALTER TABLE sync_state ADD COLUMN bound_user_id TEXT;
                ALTER TABLE sync_records ADD COLUMN user_id TEXT;
                ALTER TABLE sync_queue ADD COLUMN user_id TEXT;

                CREATE INDEX IF NOT EXISTS idx_sync_queue_user_pending
                ON sync_queue(user_id, table_name, id);

                CREATE INDEX IF NOT EXISTS idx_sync_records_user_cloud
                ON sync_records(user_id, table_name, cloud_id);

                DROP TRIGGER IF EXISTS trg_tasks_sync_insert;
                DROP TRIGGER IF EXISTS trg_tasks_sync_update;
                DROP TRIGGER IF EXISTS trg_tasks_sync_delete;

                CREATE TRIGGER trg_tasks_sync_insert
                AFTER INSERT ON tasks
                WHEN COALESCE(
                    (SELECT suppress_queue FROM sync_state WHERE id = 1),
                    0
                ) = 0
                BEGIN
                    INSERT INTO sync_queue (
                        table_name, local_id, operation, user_id
                    )
                    SELECT 'tasks', NEW.id, 'upsert', active_user_id
                    FROM sync_state
                    WHERE id = 1;
                END;

                CREATE TRIGGER trg_tasks_sync_update
                AFTER UPDATE ON tasks
                WHEN COALESCE(
                    (SELECT suppress_queue FROM sync_state WHERE id = 1),
                    0
                ) = 0
                BEGIN
                    INSERT INTO sync_queue (
                        table_name, local_id, operation, user_id
                    )
                    SELECT 'tasks', NEW.id, 'upsert', active_user_id
                    FROM sync_state
                    WHERE id = 1;
                END;

                CREATE TRIGGER trg_tasks_sync_delete
                AFTER DELETE ON tasks
                WHEN COALESCE(
                    (SELECT suppress_queue FROM sync_state WHERE id = 1),
                    0
                ) = 0
                BEGIN
                    INSERT INTO sync_queue (
                        table_name, local_id, operation, user_id
                    )
                    SELECT 'tasks', OLD.id, 'delete', active_user_id
                    FROM sync_state
                    WHERE id = 1;
                END;
            "#,
            kind: MigrationKind::Up,
        },
    ];

    // =========================================================
    // TAURI BUILDER
    // =========================================================

    let mut builder = tauri::Builder::default();

    // =========================================================
    // SINGLE INSTANCE PLUGIN
    // Must be registered before other plugins.
    // =========================================================

    #[cfg(desktop)]
    {
        builder = builder.plugin(
            tauri_plugin_single_instance::init(
                |app, _argv, _cwd| {
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.set_focus();
                    }
                },
            ),
        );
    }

    // =========================================================
    // PLUGIN REGISTRATION
    // =========================================================

    builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:myhub.db", migrations)
                .build(),
        )

        // =====================================================
        // APPLICATION SETUP
        // =====================================================

        .setup(|app| {
            // Register custom URI scheme in development.
            #[cfg(any(target_os = "linux", all(debug_assertions, windows)))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;

                app.deep_link().register_all()?;
            }

            Ok(())
        })

        .invoke_handler(tauri::generate_handler![greet])

        .run(tauri::generate_context!())
        .expect("error while running MyHub application");
}
