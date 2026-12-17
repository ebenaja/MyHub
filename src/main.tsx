
import React from "react";
import ReactDOM from "react-dom/client";

import App from "./App";
import { AuthGate } from "./components/auth/AuthGate";
import {
  initializeDatabase,
  getDatabase,
} from "./services/database";

async function bootstrap() {
  try {
    await initializeDatabase();
    // Verify local SQLite Cloud Sync tables
const db = await getDatabase();

const syncTables = await db.select<Array<{ name: string }>>(
  `
    SELECT name
    FROM sqlite_master
    WHERE type = 'table'
    AND name IN (
      'sync_state',
      'sync_records',
      'sync_queue'
    )
    ORDER BY name;
  `
);

console.log("MyHub Local Sync Tables:", syncTables);

// Verify pending synchronization records
const syncQueue = await db.select<
  Array<{
    id: number;
    table_name: string;
    local_id: number;
    operation: string;
    created_at: string;
  }>
>(
  `
    SELECT
      id,
      table_name,
      local_id,
      operation,
      created_at
    FROM sync_queue
    ORDER BY id DESC
    LIMIT 20;
  `
);

console.log("MyHub Local Sync Queue:", syncQueue);

    console.log("MyHub Database Ready");

    ReactDOM.createRoot(
      document.getElementById("root") as HTMLElement
    ).render(
      <React.StrictMode>
        <AuthGate>
          <App />
        </AuthGate>
      </React.StrictMode>
    );
  } catch (error) {
    console.error("Database initialization failed:", error);

    const root = document.getElementById("root");

    if (root) {
      root.innerHTML = `
        <div style="padding: 30px; color: #ff6b6b; font-family: sans-serif;">
          <h2>MyHub Database Error</h2>
          <p>Database gagal diinisialisasi.</p>
          <p>Periksa konfigurasi SQLite dan coba jalankan kembali aplikasi.</p>
        </div>
      `;
    }
  }
}

bootstrap();
