import { useEffect, useState } from "react";
import { Routes, Route } from "react-router-dom";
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

  if (!ready) {
    return <div className="loading">Loading Scientia...</div>;
  }

  return (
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
  );
}

export default App;
