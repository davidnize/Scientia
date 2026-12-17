import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";

// The version of this APK. Increase it in package.json before building a new APK.
import { version as APP_VERSION } from "../../package.json";

const RELEASES_URL = "https://api.github.com/repos/davidnize/Scientia/releases/latest";

// Returns true when latest is newer than current, e.g. "1.0.1" > "1.0.0"
function isNewer(latest, current) {
  const a = latest.split(".").map(Number);
  const b = current.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}

// MovieBox-style update check. Only runs inside the Android app, not on the website/PWA.
function AppUpdater() {
  const [update, setUpdate] = useState(null);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    async function checkForUpdate() {
      try {
        const response = await fetch(RELEASES_URL);
        if (!response.ok) return;
        const release = await response.json();
        const latestVersion = (release.tag_name || "").replace(/^v/, "");
        const apk = (release.assets || []).find((asset) => asset.name.endsWith(".apk"));
        if (!apk || !isNewer(latestVersion, APP_VERSION)) return;
        if (localStorage.getItem("scientiaSkippedUpdate") === latestVersion) return;
        setUpdate({ version: latestVersion, notes: release.body || "", url: apk.browser_download_url });
      } catch (error) {
        console.log("Update check did not work", error.message);
      }
    }
    checkForUpdate();
  }, []);

  if (!update) return null;

  function later() {
    localStorage.setItem("scientiaSkippedUpdate", update.version);
    setUpdate(null);
  }

  return (
    <div className="update-scrim">
      <div className="update-modal">
        <h2>Update available — v{update.version}</h2>
        {update.notes && <p className="update-notes">{update.notes}</p>}
        <div className="update-actions">
          <button className="update-later" onClick={later}>Later</button>
          <a className="update-now" href={update.url} target="_blank" rel="noreferrer" onClick={() => setUpdate(null)}>
            Update now
          </a>
        </div>
      </div>
    </div>
  );
}

export default AppUpdater;
