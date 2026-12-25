import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { pdfjs } from "react-pdf";
import { Icon } from "./TopBar";
import { API_URL } from "../db/sync";
import { getFile, isSaved, saveFile } from "../storage/offlineFiles";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

const imageExtensions = ["jpg", "jpeg", "png", "webp"];
const thumbMemory = {};
let thumbActive = 0;
const thumbWaiting = [];

function thumbKey(material) {
  return "scientia-thumb-" + material.id + "-" + (material.updated_at || "");
}

function readSavedThumb(material) {
  const key = thumbKey(material);
  if (thumbMemory[key]) return thumbMemory[key];
  try {
    const saved = localStorage.getItem(key);
    if (saved) {
      thumbMemory[key] = saved;
      return saved;
    }
  } catch (error) {
    // localStorage can be full or blocked; the thumbnail can still be made again
  }
  return "";
}

function saveThumb(material, dataUrl) {
  const key = thumbKey(material);
  thumbMemory[key] = dataUrl;
  try {
    localStorage.setItem(key, dataUrl);
  } catch (error) {
    // Keep the thumbnail in memory even if it cannot be stored
  }
}

// Makes a small JPEG of an image or of the first PDF page
function drawThumb(source, width, height) {
  const canvas = document.createElement("canvas");
  const maxWidth = 92;
  const scale = Math.min(1, maxWidth / width);
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.7);
}

async function blobToThumb(blob, fileExt) {
  if (imageExtensions.includes(fileExt)) {
    const url = URL.createObjectURL(blob);
    try {
      const image = await new Promise((resolve, reject) => {
        const picture = new Image();
        picture.onload = () => resolve(picture);
        picture.onerror = reject;
        picture.src = url;
      });
      return drawThumb(image, image.naturalWidth, image.naturalHeight);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  const data = new Uint8Array(await blob.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data: data }).promise;
  try {
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const scale = 92 / viewport.width;
    const small = page.getViewport({ scale: scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(small.width));
    canvas.height = Math.max(1, Math.round(small.height));
    await page.render({ canvasContext: canvas.getContext("2d"), viewport: small }).promise;
    return canvas.toDataURL("image/jpeg", 0.7);
  } finally {
    pdf.destroy();
  }
}

async function loadThumbBlob(material) {
  const savedFile = await getFile(material.id);
  if (savedFile) return savedFile;
  if (!navigator.onLine) return null;
  const response = await fetch(API_URL + "/files/" + material.id);
  if (!response.ok) return null;
  return await response.blob();
}

// Make two thumbnails at a time, so opening a course stays light on the phone
function queueThumb(work) {
  return new Promise((resolve, reject) => {
    thumbWaiting.push({ work: work, resolve: resolve, reject: reject });
    pumpThumbs();
  });
}

function pumpThumbs() {
  while (thumbActive < 2 && thumbWaiting.length > 0) {
    const job = thumbWaiting.shift();
    thumbActive++;
    Promise.resolve().then(job.work).then(job.resolve, job.reject).finally(() => {
      thumbActive--;
      pumpThumbs();
    });
  }
}

async function makeThumb(material) {
  const cached = readSavedThumb(material);
  if (cached) return cached;

  const fileExt = (material.file_ext || "pdf").toLowerCase();
  if (fileExt !== "pdf" && !imageExtensions.includes(fileExt)) return "";

  const blob = await loadThumbBlob(material);
  if (!blob) return "";
  const dataUrl = await blobToThumb(blob, fileExt);
  if (dataUrl) saveThumb(material, dataUrl);
  return dataUrl;
}

function FileThumb({ material }) {
  const boxRef = useRef(null);
  const [thumb, setThumb] = useState(() => material.preview_url || readSavedThumb(material));

  useEffect(() => {
    if (material.preview_url) {
      setThumb(material.preview_url);
      return;
    }
    const cached = readSavedThumb(material);
    if (cached) {
      setThumb(cached);
      return;
    }

    const node = boxRef.current;
    if (!node) return;
    let cancelled = false;

    function startThumb() {
      queueThumb(() => makeThumb(material)).then((url) => {
        if (!cancelled && url) setThumb(url);
      }).catch(() => {
        // Keep the placeholder icon if a preview cannot be made
      });
    }

    if (!window.IntersectionObserver) {
      startThumb();
      return () => {
        cancelled = true;
      };
    }

    const observer = new IntersectionObserver((entries) => {
      if (!entries[0] || !entries[0].isIntersecting) return;
      observer.disconnect();
      startThumb();
    }, { rootMargin: "80px" });

    observer.observe(node);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [material.id, material.preview_url, material.updated_at, material.file_ext]);

  if (thumb) {
    return <img ref={boxRef} className="thumb-img" src={thumb} alt="" />;
  }
  return (
    <div className="thumb" ref={boxRef}>
      <span></span><span></span><span></span><span></span>
    </div>
  );
}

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
        <FileThumb material={material} />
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
