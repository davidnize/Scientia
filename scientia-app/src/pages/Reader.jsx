import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Document, Page, pdfjs } from "react-pdf";
import TopBar, { Icon } from "../components/TopBar";
import { formatSize, fileTypeName } from "../components/FileRow";
import { getMaterial, getCourse } from "../db/localDb";
import { API_URL } from "../db/sync";
import { getFile, saveFile, deleteFile, isSaved } from "../storage/offlineFiles";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

const imageExtensions = ["jpg", "jpeg", "png", "webp"];
const officeExtensions = ["ppt", "pptx", "doc", "docx", "xls", "xlsx", "odp", "odt", "ods"];

const mimeExtensions = {
  "application/pdf": "pdf",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.oasis.opendocument.presentation": "odp",
  "application/vnd.oasis.opendocument.text": "odt",
  "application/vnd.oasis.opendocument.spreadsheet": "ods",
  "text/plain": "txt",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

// Works out the file type from the material, the server's Content-Type, or the first bytes of the file.
// Unknown or older files count as PDF.
async function findFileExt(blob, material, headerType) {
  if (material && material.file_ext) return material.file_ext.toLowerCase();

  const mime = (headerType || blob.type || "").split(";")[0].trim().toLowerCase();
  if (mimeExtensions[mime]) return mimeExtensions[mime];

  const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const start = String.fromCharCode(...bytes);
  if (start.startsWith("%PDF")) return "pdf";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "jpg";
  if (bytes[0] === 0x89 && start.slice(1, 4) === "PNG") return "png";
  if (start.startsWith("RIFF") && start.slice(8, 12) === "WEBP") return "webp";
  if (start.startsWith("PK")) return "pptx";
  return "pdf";
}

function isPhoneScreen() {
  return window.innerWidth <= 720;
}

function touchDistance(first, second) {
  const dx = first.clientX - second.clientX;
  const dy = first.clientY - second.clientY;
  return Math.sqrt(dx * dx + dy * dy);
}

function touchMidpoint(first, second) {
  return {
    x: (first.clientX + second.clientX) / 2,
    y: (first.clientY + second.clientY) / 2,
  };
}

function clamp(value, min, max) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

// Pinch to zoom, drag to pan, and double-tap to zoom in or out
function ZoomPane({ children, resetKey }) {
  const paneRef = useRef(null);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const scaleRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const gestureRef = useRef(null);
  const lastTapRef = useRef(0);

  scaleRef.current = scale;
  panRef.current = pan;

  useEffect(() => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  }, [resetKey]);

  function clampPan(nextPan, nextScale) {
    const pane = paneRef.current;
    const inner = pane ? pane.querySelector(".zoom-inner") : null;
    if (!pane || !inner || nextScale <= 1) return { x: 0, y: 0 };
    const minX = Math.min(0, pane.clientWidth - inner.offsetWidth * nextScale);
    const minY = Math.min(0, pane.clientHeight - inner.offsetHeight * nextScale);
    return {
      x: clamp(nextPan.x, minX, 0),
      y: clamp(nextPan.y, minY, 0),
    };
  }

  function applyZoom(nextScale, nextPan) {
    const zoom = clamp(nextScale, 1, 4);
    setScale(zoom);
    setPan(clampPan(nextPan, zoom));
  }

  function zoomAround(pointX, pointY, nextScale) {
    const pane = paneRef.current;
    if (!pane) return;
    const rect = pane.getBoundingClientRect();
    const x = pointX - rect.left;
    const y = pointY - rect.top;
    const currentScale = scaleRef.current;
    const currentPan = panRef.current;
    const ratio = nextScale / currentScale;
    applyZoom(nextScale, {
      x: x - (x - currentPan.x) * ratio,
      y: y - (y - currentPan.y) * ratio,
    });
  }

  useEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;

    function onTouchStart(event) {
      if (event.touches.length === 2) {
        event.preventDefault();
        const first = event.touches[0];
        const second = event.touches[1];
        gestureRef.current = {
          type: "pinch",
          startDist: touchDistance(first, second) || 1,
          startScale: scaleRef.current,
          startPan: panRef.current,
          startMid: touchMidpoint(first, second),
        };
      } else if (event.touches.length === 1) {
        const now = Date.now();
        if (now - lastTapRef.current < 280) {
          event.preventDefault();
          const touch = event.touches[0];
          if (scaleRef.current > 1) applyZoom(1, { x: 0, y: 0 });
          else zoomAround(touch.clientX, touch.clientY, 2.5);
          lastTapRef.current = 0;
          gestureRef.current = null;
          return;
        }
        lastTapRef.current = now;
        if (scaleRef.current > 1) {
          gestureRef.current = {
            type: "pan",
            startX: event.touches[0].clientX,
            startY: event.touches[0].clientY,
            startPan: panRef.current,
          };
        }
      }
    }

    function onTouchMove(event) {
      const gesture = gestureRef.current;
      if (!gesture) return;

      if (gesture.type === "pinch" && event.touches.length === 2) {
        event.preventDefault();
        const first = event.touches[0];
        const second = event.touches[1];
        const nextScale = clamp(gesture.startScale * (touchDistance(first, second) / gesture.startDist), 1, 4);
        const mid = touchMidpoint(first, second);
        const rect = pane.getBoundingClientRect();
        const startX = gesture.startMid.x - rect.left;
        const startY = gesture.startMid.y - rect.top;
        const ratio = nextScale / gesture.startScale;
        applyZoom(nextScale, {
          x: startX - (startX - gesture.startPan.x) * ratio + (mid.x - gesture.startMid.x),
          y: startY - (startY - gesture.startPan.y) * ratio + (mid.y - gesture.startMid.y),
        });
      } else if (gesture.type === "pan" && event.touches.length === 1 && scaleRef.current > 1) {
        event.preventDefault();
        setPan(clampPan({
          x: gesture.startPan.x + (event.touches[0].clientX - gesture.startX),
          y: gesture.startPan.y + (event.touches[0].clientY - gesture.startY),
        }, scaleRef.current));
      }
    }

    function onTouchEnd(event) {
      if (event.touches.length === 0) {
        gestureRef.current = null;
        if (scaleRef.current < 1.05) applyZoom(1, { x: 0, y: 0 });
      } else if (event.touches.length === 1 && gestureRef.current && gestureRef.current.type === "pinch") {
        gestureRef.current = {
          type: "pan",
          startX: event.touches[0].clientX,
          startY: event.touches[0].clientY,
          startPan: panRef.current,
        };
      }
    }

    function onWheel(event) {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const nextScale = clamp(scaleRef.current + (event.deltaY < 0 ? 0.2 : -0.2), 1, 4);
      zoomAround(event.clientX, event.clientY, nextScale);
    }

    function onMouseDown(event) {
      if (scaleRef.current <= 1 || event.button !== 0) return;
      gestureRef.current = {
        type: "mouse",
        startX: event.clientX,
        startY: event.clientY,
        startPan: panRef.current,
      };
    }

    function onMouseMove(event) {
      const gesture = gestureRef.current;
      if (!gesture || gesture.type !== "mouse") return;
      setPan(clampPan({
        x: gesture.startPan.x + (event.clientX - gesture.startX),
        y: gesture.startPan.y + (event.clientY - gesture.startY),
      }, scaleRef.current));
    }

    function onMouseUp() {
      if (gestureRef.current && gestureRef.current.type === "mouse") gestureRef.current = null;
    }

    pane.addEventListener("touchstart", onTouchStart, { passive: false });
    pane.addEventListener("touchmove", onTouchMove, { passive: false });
    pane.addEventListener("touchend", onTouchEnd);
    pane.addEventListener("touchcancel", onTouchEnd);
    pane.addEventListener("wheel", onWheel, { passive: false });
    pane.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      pane.removeEventListener("touchstart", onTouchStart);
      pane.removeEventListener("touchmove", onTouchMove);
      pane.removeEventListener("touchend", onTouchEnd);
      pane.removeEventListener("touchcancel", onTouchEnd);
      pane.removeEventListener("wheel", onWheel);
      pane.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  function zoomBy(amount) {
    const pane = paneRef.current;
    if (!pane) return;
    const rect = pane.getBoundingClientRect();
    zoomAround(rect.left + rect.width / 2, rect.top + rect.height / 2, scaleRef.current + amount);
  }

  return (
    <div className={"zoom-pane" + (scale > 1 ? " zoomed" : "")} ref={paneRef}>
      <div
        className="zoom-inner"
        style={{ transform: "translate(" + pan.x + "px, " + pan.y + "px) scale(" + scale + ")" }}
      >
        {children}
      </div>
      <div className="zoom-buttons">
        <button className="round-btn" type="button" aria-label="Zoom out" onClick={() => zoomBy(-0.4)}>
          <Icon name="minus" size={18} />
        </button>
        <button className="round-btn" type="button" aria-label="Zoom in" onClick={() => zoomBy(0.4)}>
          <Icon name="plus" size={18} />
        </button>
      </div>
    </div>
  );
}

// Draws a PDF page when it is near the screen, so long files stay smooth to scroll
function PdfPageSlot({ pageNumber, width }) {
  const slotRef = useRef(null);
  const [showPage, setShowPage] = useState(pageNumber <= 2);

  useEffect(() => {
    if (showPage) return;
    const slot = slotRef.current;
    if (!slot) return;

    // Watch the reader pane when it is the part that scrolls, otherwise watch the window
    let scrollRoot = slot.parentElement;
    while (scrollRoot) {
      const overflowY = window.getComputedStyle(scrollRoot).overflowY;
      if (overflowY === "auto" || overflowY === "scroll") break;
      scrollRoot = scrollRoot.parentElement;
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries[0] && entries[0].isIntersecting) {
        setShowPage(true);
        observer.disconnect();
      }
    }, { root: scrollRoot, rootMargin: "900px 0px" });

    observer.observe(slot);
    return () => observer.disconnect();
  }, [showPage]);

  return (
    <div
      className="pdf-page-slot"
      ref={slotRef}
      style={showPage ? undefined : { minHeight: Math.round(width * 1.35) }}
    >
      {showPage && (
        <Page pageNumber={pageNumber} width={width} renderTextLayer={false} renderAnnotationLayer={false} />
      )}
    </div>
  );
}

function PdfPages({ pages, width }) {
  if (pages <= 0) return null;
  return Array.from({ length: pages }, (item, index) => (
    <PdfPageSlot key={index} pageNumber={index + 1} width={width} />
  ));
}

function Reader() {
  const { materialId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const adminMode = searchParams.get("admin") === "1";

  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [pages, setPages] = useState(0);
  const [saved, setSaved] = useState(isSaved(materialId));
  const [width, setWidth] = useState(360);
  const boxRef = useRef(null);
  const [fileExt, setFileExt] = useState("");
  const [fileUrl, setFileUrl] = useState("");
  const [text, setText] = useState("");
  const [fullscreen, setFullscreen] = useState(isPhoneScreen());
  const [phoneScreen, setPhoneScreen] = useState(isPhoneScreen());

  const material = getMaterial(materialId);
  const course = material ? getCourse(material.course_id) : null;

  useEffect(() => {
    async function loadFile() {
      // In admin mode always load the pending file from the server, not a file saved on the phone
      const savedFile = adminMode ? null : await getFile(materialId);
      if (savedFile) {
        setFileExt(await findFileExt(savedFile, material, ""));
        setFile(savedFile);
        return;
      }

      if (!navigator.onLine) {
        setError("This file needs internet. Save it while online to read it offline.");
        return;
      }
      try {
        let response;
        if (adminMode) {
          response = await fetch(API_URL + "/admin/files/" + materialId, {
            headers: { "x-admin-key": localStorage.getItem("scientia-admin-key") || "" },
          });
        } else {
          response = await fetch(API_URL + "/files/" + materialId);
        }
        if (response.status === 404 && adminMode) {
          setError("File not found on the server. It may have been uploaded before cloud storage was set up.");
          return;
        }
        if (!response.ok) throw new Error("Not found");
        const blob = await response.blob();
        setFileExt(await findFileExt(blob, adminMode ? null : material, response.headers.get("Content-Type")));
        setFile(blob);
      } catch (loadError) {
        setError("Could not open this file.");
      }
    }
    loadFile();
  }, [materialId]);

  useEffect(() => {
    function measure() {
      const phone = isPhoneScreen();
      setPhoneScreen(phone);
      if (phone) setFullscreen(true);
      if (boxRef.current) setWidth(Math.max(240, boxRef.current.clientWidth));
    }
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [file, fullscreen]);

  // Make a link for images, and read the text of .txt files
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setFileUrl(url);
    if (fileExt === "txt") {
      file.text().then((content) => setText(content));
    }
    return () => URL.revokeObjectURL(url);
  }, [file, fileExt]);

  useEffect(() => {
    function onKey(event) {
      if (event.key === "Escape" && fullscreen && !phoneScreen) setFullscreen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen, phoneScreen]);

  async function toggleSaved() {
    if (saved) {
      await deleteFile(materialId);
      setSaved(false);
    } else if (file) {
      await saveFile(materialId, file);
      setSaved(true);
    }
  }

  let title = "File";
  if (material) title = material.title;
  if (adminMode && !material) title = "Pending file";

  // Downloads the file with its real extension, so the phone or laptop opens it in the right app
  function downloadFile() {
    const link = document.createElement("a");
    link.href = fileUrl;
    const name = course ? course.code + " - " + title : title;
    link.download = (name + "." + (fileExt || "pdf")).replace(/[\\/:*?"<>|]/g, "_");
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function closeFullscreen() {
    if (phoneScreen) navigate(-1);
    else setFullscreen(false);
  }

  const isPdf = !fileExt || fileExt === "pdf";
  const isImage = imageExtensions.includes(fileExt);
  const isOffice = officeExtensions.includes(fileExt);
  const canZoom = file && (isPdf || isImage);
  // Draw the PDF a bit larger in fullscreen so pinch-zoom stays sharp
  const pageWidth = fullscreen ? Math.min(Math.round(width * 2), 1400) : width;

  const readerBody = (
    <>
      {error && <p className="muted">{error}</p>}
      {!error && !file && <p className="muted">Loading...</p>}
      {file && isPdf && (
        <Document file={file} onLoadSuccess={(pdf) => setPages(pdf.numPages)}
          onLoadError={() => setError("This PDF could not be opened.")} loading="Loading...">
          {/* Show every page so the whole PDF can be scrolled through */}
          <PdfPages pages={pages > 0 ? pages : 1} width={pageWidth} />
        </Document>
      )}
      {file && isImage && (
        <img className="reader-img" src={fileUrl} alt={title} />
      )}
      {file && fileExt === "txt" && <pre className="reader-text">{text}</pre>}
      {file && isOffice && (
        <div className="doc-card">
          <span className="doc-badge">{fileExt.toUpperCase()}</span>
          <div className="fn">{title}</div>
          <div className="fm">{fileExt.toUpperCase()} file{file.size ? " · " + formatSize(file.size) : ""}</div>
          <p className="muted small">This file opens in its own app, like PowerPoint, Word or WPS. Download it to view it.</p>
          <button className="primary" onClick={downloadFile}>
            <Icon name="download" size={16} /> Download file
          </button>
        </div>
      )}
    </>
  );

  return (
    <div className={"page reader-page" + (fullscreen ? " reader-page-full" : "")}>
      {!fullscreen && <TopBar back crumb={course ? course.code : ""} showUpload={false} />}

      <div className={fullscreen ? "reader-full" : "stack"}>
        {!fullscreen && (
          <div className="reader-head">
            <div>
              <div className="fn">{title}</div>
              {material && <div className="fm">{fileExt ? fileExt.toUpperCase() : fileTypeName(material)} · {formatSize(material.file_size)}</div>}
            </div>
            <div className="reader-head-actions">
              {file && (
                <button className="pill-btn" onClick={() => setFullscreen(true)}>
                  <Icon name="expand" size={16} /> Fullscreen
                </button>
              )}
              {!adminMode && file && (
                <button className="pill-btn" onClick={toggleSaved}>
                  <Icon name={saved ? "trash" : "download"} size={16} />
                  {saved ? "Remove from phone" : "Save offline"}
                </button>
              )}
            </div>
          </div>
        )}

        {fullscreen && (
          <div className="reader-full-bar">
            <button className="icon-btn" onClick={closeFullscreen} aria-label="Close fullscreen">
              <Icon name="close" />
            </button>
            <div className="reader-full-title">
              <div className="fn small">{title}</div>
            </div>
            {!adminMode && file && (
              <button className="icon-btn" onClick={toggleSaved} aria-label={saved ? "Remove from phone" : "Save offline"}>
                <Icon name={saved ? "trash" : "download"} />
              </button>
            )}
          </div>
        )}

        <div className={"reader" + (fullscreen ? " reader-full-body" : "")} ref={boxRef}>
          {canZoom ? <ZoomPane resetKey={materialId + "-" + fullscreen}>{readerBody}</ZoomPane> : readerBody}
        </div>

        {file && (isImage || fileExt === "txt") && (
          <div className="pager">
            <span></span>
            <button className="chip" onClick={downloadFile}>
              <Icon name="download" size={16} /> Download file
            </button>
          </div>
        )}

      </div>
    </div>
  );
}

export default Reader;
