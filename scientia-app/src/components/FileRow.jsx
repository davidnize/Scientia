import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "./TopBar";
import { API_URL } from "../db/sync";
import { isSaved, saveFile } from "../storage/offlineFiles";

// The file type label shown under a file name, for example "PDF" or "PPTX"
export function fileTypeName(material) {
  return material && material.file_ext ? material.file_ext.toUpperCase() : "PDF";
}

export function formatSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

const reasons = ["Wrong course", "Missing page", "Blurry scan"];

function FileRow({ material, nested }) {
  const navigate = useNavigate();
  const [saved, setSaved] = useState(isSaved(material.id));
  const [saving, setSaving] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [message, setMessage] = useState("");

  const isMemo = material.type === "memo";
  let details = fileTypeName(material) + " · " + formatSize(material.file_size);
  if (isMemo) details = "Worked solutions · " + formatSize(material.file_size);
  if (saved) details = details + " · Saved";
  else if (!navigator.onLine) details = details + " · Needs internet";

  async function handleSave(event) {
    event.stopPropagation();
    if (saved || saving) return;
    if (!navigator.onLine) {
      setMessage("You're offline. Try again when you have internet.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(API_URL + "/files/" + material.id);
      if (!response.ok) throw new Error("Download failed");
      const blob = await response.blob();
      await saveFile(material.id, blob);
      setSaved(true);
    } catch (error) {
      setMessage("Could not save this file.");
    }
    setSaving(false);
  }

  async function sendReport(reason) {
    setShowReport(false);
    try {
      const response = await fetch(API_URL + "/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ material_id: material.id, reason: reason }),
      });
      if (!response.ok) throw new Error("Report failed");
      setMessage("Thanks, we'll check it.");
    } catch (error) {
      setMessage("Could not send. Try again when you have internet.");
    }
  }

  return (
    <div className={"file-wrap" + (nested ? " nested" : "")}>
      <div className={"file" + (nested ? " memo" : "")} onClick={() => navigate("/read/" + material.id)}>
        {material.preview_url ? (
          <img className="thumb-img" src={material.preview_url} alt="First page" />
        ) : (
          <div className="thumb">
            <span></span><span></span><span></span><span></span>
          </div>
        )}
        <div className="ft">
          <div className="fn">{isMemo ? "Memo · " + material.title : material.title}</div>
          <div className="fm">{details}</div>
        </div>
        <button className="round-btn" aria-label="Report a problem"
          onClick={(event) => { event.stopPropagation(); setShowReport(!showReport); }}>
          <Icon name="flag" size={18} />
        </button>
        <button className="round-btn accent" onClick={handleSave} aria-label="Save offline">
          <Icon name={saved ? "check" : "download"} size={18} />
        </button>
      </div>

      {showReport && (
        <div className="report-row">
          <span className="muted small">What's wrong?</span>
          {reasons.map((reason) => (
            <button key={reason} className="chip" onClick={() => sendReport(reason)}>{reason}</button>
          ))}
        </div>
      )}
      {message && <p className="muted small file-msg">{message}</p>}
    </div>
  );
}

export default FileRow;
