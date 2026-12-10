import { applySync, getLastSync } from "./localDb";

export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000";

let syncing = false;

export async function syncNow() {
  if (!navigator.onLine || syncing) return false;
  syncing = true;

  try {
    const since = getLastSync() || "";
    const response = await fetch(API_URL + "/sync?since=" + encodeURIComponent(since));
    if (!response.ok) {
      throw new Error("Sync failed with status " + response.status);
    }
    const data = await response.json();
    await applySync(data);
    return true;
  } catch (error) {
    console.log("Sync did not work, using the saved catalog", error.message);
    return false;
  } finally {
    syncing = false;
  }
}

export function startBackgroundSync(onSynced) {
  async function runSync() {
    const changed = await syncNow();
    if (changed) onSynced();
  }

  runSync();
  setInterval(runSync, 5 * 60 * 1000);
  window.addEventListener("online", runSync);
}
