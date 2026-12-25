import { useEffect, useState } from "react";
import { Routes, Route } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { openLocalDb } from "./db/localDb";
import { startBackgroundSync } from "./db/sync";
import { loadSavedTheme } from "./components/ThemeSwitcher";
import AppUpdater from "./components/AppUpdater";
import Front from "./pages/Front";
import Schools from "./pages/Schools";
import Programmes from "./pages/Programmes";
import Year from "./pages/Year";
import Course from "./pages/Course";
import Reader from "./pages/Reader";
import Upload from "./pages/Upload";
import AdminApprovals from "./pages/AdminApprovals";
import Suggest from "./pages/Suggest";

// Opening animation: shown once per cold app launch (App only mounts once, route changes don't remount it)
function LaunchOverlay() {
  const [visible, setVisible] = useState(true);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      setVisible(false);
      return;
    }
    // 320ms gentle pop/settle, hold, then 280ms fade-out, then remove the overlay
    const fadeTimer = setTimeout(() => setLeaving(true), 1320);
    const doneTimer = setTimeout(() => setVisible(false), 1600);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, []);

  if (!visible) {
    return null;
  }

  return (
    <div className={leaving ? "launch-overlay leaving" : "launch-overlay"} aria-hidden="true">
      <svg className="launch-book" viewBox="0 0 100 100" width="112" height="112">
        <path d="M47.5 27 C40 20.5 29 17.5 15 19 C11.8 19.3 9.5 21.8 9.5 25 L9.5 68 C9.5 71.5 12.2 74 15.6 73.6 C28 72.2 39.5 75.5 47.5 83 Z" />
        <path d="M52.5 27 C60 20.5 71 17.5 85 19 C88.2 19.3 90.5 21.8 90.5 25 L90.5 68 C90.5 71.5 87.8 74 84.4 73.6 C72 72.2 60.5 75.5 52.5 83 Z" />
      </svg>
      <div className="launch-word">Scientia</div>
    </div>
  );
}

function App() {
  const [ready, setReady] = useState(false);
  const [syncCount, setSyncCount] = useState(0);

  useEffect(() => {
    loadSavedTheme();

    async function start() {
      await openLocalDb();
      setReady(true);
      startBackgroundSync(() => setSyncCount((count) => count + 1));
    }
    start();
  }, []);

  // Android back button: go to the previous page, and only close the app when there is no page to go back to
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) {
      return;
    }
    const listener = CapacitorApp.addListener("backButton", ({ canGoBack }) => {
      if (canGoBack) {
        window.history.back();
      } else {
        CapacitorApp.exitApp();
      }
    });
    return () => {
      listener.then((handle) => handle.remove());
    };
  }, []);

  // The overlay stays in the same spot so it is not restarted when loading finishes
  return (
    <>
    {!ready ? (
    <div className="loading">Loading Scientia...</div>
    ) : (
    <div className="app" data-sync={syncCount}>
      <Routes>
        <Route path="/" element={<Front />} />
        <Route path="/uni/:universityId" element={<Schools />} />
        <Route path="/school/:schoolId" element={<Programmes />} />
        <Route path="/programme/:programmeId/y/:year" element={<Year />} />
        <Route path="/course/:courseId" element={<Course />} />
        <Route path="/read/:materialId" element={<Reader />} />
        <Route path="/upload" element={<Upload />} />
        <Route path="/suggest" element={<Suggest />} />
        <Route path="/admin-approvals" element={<AdminApprovals />} />
        <Route path="*" element={<Front />} />
      </Routes>
      <AppUpdater />
    </div>
    )}
    <LaunchOverlay />
    </>
  );
}

export default App;
