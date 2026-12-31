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

function readUInt16(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUInt32(bytes, offset) {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

function decodeUtf16(bytes, start, end) {
  let text = "";
  for (let i = start; i + 1 < end; i += 2) {
    text += String.fromCharCode(bytes[i] | (bytes[i + 1] << 8));
  }
  return text;
}

function decodeLatin1(bytes, start, end) {
  let text = "";
  for (let i = start; i < end; i++) {
    text += String.fromCharCode(bytes[i]);
  }
  return text;
}

// Old .doc files keep their text in pieces, listed in the table stream
async function readDocText(file) {
  const CFB = await import("cfb");
  const cfb = CFB.read(new Uint8Array(await file.arrayBuffer()), { type: "array" });
  const wordEntry = CFB.find(cfb, "WordDocument");
  if (!wordEntry) throw new Error("No WordDocument stream");
  const wd = new Uint8Array(wordEntry.content);
  const flags = readUInt16(wd, 0x0a);
  const tableEntry = CFB.find(cfb, (flags & 0x0200) ? "1Table" : "0Table");
  if (!tableEntry) throw new Error("No table stream");
  const table = new Uint8Array(tableEntry.content);
  const fcClx = readUInt32(wd, 0x01a2);
  const end = fcClx + readUInt32(wd, 0x01a6);

  let pieces = "";
  let pos = fcClx;
  while (pos < end) {
    const clxt = table[pos];
    if (clxt === 1) {
      pos += 3 + readUInt16(table, pos + 1);
      continue;
    }
    if (clxt !== 2) break;
    const lcb = readUInt32(table, pos + 1);
    const pcdStart = pos + 5;
    const count = (lcb - 4) / 12;
    for (let i = 0; i < count; i++) {
      const cpStart = readUInt32(table, pcdStart + i * 4);
      const cpEnd = readUInt32(table, pcdStart + (i + 1) * 4);
      const fc = readUInt32(table, pcdStart + (count + 1) * 4 + i * 8 + 2);
      const compressed = (fc & 0x40000000) !== 0;
      const offset = compressed ? (fc & 0x3fffffff) / 2 : (fc & 0x3fffffff);
      const chars = cpEnd - cpStart;
      if (compressed) pieces += decodeLatin1(wd, offset, offset + chars);
      else pieces += decodeUtf16(wd, offset, offset + chars * 2);
    }
    break;
  }

  // Turn Word's special characters into normal line breaks and drop hidden field codes
  let out = "";
  let inFieldCode = false;
  for (const ch of pieces) {
    if (ch === "\u0013") { inFieldCode = true; continue; }
    if (ch === "\u0014") { inFieldCode = false; continue; }
    if (ch === "\u0015") { inFieldCode = false; continue; }
    if (inFieldCode) continue;
    if (ch === "\r" || ch === "\u000b" || ch === "\u000c") out += "\n";
    else if (ch === "\u0007") out += "\t";
    else if (ch >= " " || ch === "\t") out += ch;
  }
  return out.trim();
}

// Old .ppt files store slide text in text records inside the PowerPoint Document stream
async function readPptSlides(file) {
  const CFB = await import("cfb");
  const cfb = CFB.read(new Uint8Array(await file.arrayBuffer()), { type: "array" });
  const entry = CFB.find(cfb, "PowerPoint Document");
  if (!entry) throw new Error("No PowerPoint Document stream");
  const data = new Uint8Array(entry.content);
  const slides = [];
  let current = null;

  function addText(text) {
    if (!current) {
      current = [];
      slides.push(current);
    }
    current.push(text);
  }

  function walk(start, end) {
    let pos = start;
    while (pos + 8 <= end) {
      const ver = readUInt16(data, pos) & 0xf;
      const type = readUInt16(data, pos + 2);
      const len = readUInt32(data, pos + 4);
      const body = pos + 8;
      if (body + len > end) break;
      if (type === 1006) {
        current = [];
        slides.push(current);
      }
      if (type === 4000) addText(decodeUtf16(data, body, body + len));
      if (type === 4008) addText(decodeLatin1(data, body, body + len));
      if (ver === 0xf) walk(body, body + len);
      pos = body + len;
    }
  }
  walk(0, data.length);

  const result = [];
  for (const slide of slides) {
    const lines = [];
    for (const part of slide) {
      for (const line of part.split(/[\r\u000b]/)) {
        if (line.trim() !== "" && line.trim() !== "*") lines.push(line.trim());
      }
    }
    // Skip the slide master's placeholder text
    // Skip the master slide's placeholder lines like "Second level"
    const placeholderLines = ["Second level", "Third level", "Fourth level", "Fifth level"];
    const realLines = lines.filter((line) => !line.startsWith("Click to edit Master") && !placeholderLines.includes(line));
    if (realLines.length > 0) result.push(realLines);
  }
  return result;
}

// OpenDocument files (odt, odp) are zip files with the text inside content.xml
async function readOpenDocumentSlides(file) {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(file);
  const xml = await zip.file("content.xml").async("string");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const pages = Array.from(doc.getElementsByTagName("draw:page"));
  const groups = pages.length > 0 ? pages : [doc.documentElement];
  const result = [];
  for (const group of groups) {
    const lines = [];
    const paragraphs = Array.from(group.getElementsByTagName("*")).filter((node) => node.tagName === "text:p" || node.tagName === "text:h");
    for (const paragraph of paragraphs) {
      const line = (paragraph.textContent || "").trim();
      if (line !== "") lines.push(line);
    }
    if (lines.length > 0) result.push(lines);
  }
  return result;
}

// Keeps the document at its real size and scales the whole thing down to fit the reader
function fitOfficeContent(container, content) {
  if (!container || !content || container.clientWidth === 0) return;

  let holder = content.parentElement;
  if (holder === container) {
    holder = document.createElement("div");
    holder.className = "office-scale";
    container.insertBefore(holder, content);
    holder.appendChild(content);
  }

  // Measure without the previous scale
  content.style.transform = "none";
  if (content.classList.contains("docx-wrapper")) {
    let pageWidth = 0;
    for (const page of content.querySelectorAll("section.docx")) {
      if (page.parentElement === content) {
        pageWidth = Math.max(pageWidth, page.offsetWidth);
      }
    }
    if (pageWidth > 0) content.style.width = pageWidth + "px";
  }

  const naturalWidth = content.offsetWidth;
  const naturalHeight = Math.max(content.offsetHeight, content.scrollHeight);
  if (!naturalWidth || !naturalHeight) return;

  // A little space on each side keeps the page border inside the reader
  const available = Math.max(1, container.clientWidth - 4);
  let scale = Math.min(1, available / naturalWidth);

  content.style.transformOrigin = "top left";
  content.style.transform = "scale(" + scale + ")";
  holder.style.width = naturalWidth * scale + "px";
  holder.style.height = naturalHeight * scale + "px";
}

// Shows Word, PowerPoint, Excel and OpenDocument files inside the reader
function OfficePreview({ file, fileExt, width, onDownload }) {
  const boxRef = useRef(null);
  const sheetBoxRef = useRef(null);
  const [status, setStatus] = useState("loading");
  const [slides, setSlides] = useState([]);
  const [sheets, setSheets] = useState([]);
  const [sheetIndex, setSheetIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setSlides([]);
    setSheets([]);
    setSheetIndex(0);

    async function showOfficeFile() {
      const box = boxRef.current;
      if (box) box.innerHTML = "";
      try {
        if (fileExt === "docx") {
          const { renderAsync } = await import("docx-preview");
          if (cancelled || !boxRef.current) return;
          await renderAsync(file, boxRef.current, null, { inWrapper: true, ignoreLastRenderedPageBreak: false });
        } else if (fileExt === "pptx") {
          const { init } = await import("pptx-preview");
          if (cancelled || !boxRef.current) return;
          const slideWidth = 960;
          const previewer = init(boxRef.current, {
            width: slideWidth,
            height: Math.round(slideWidth * 0.5625),
            mode: "list",
          });
          await previewer.preview(await file.arrayBuffer());
        } else if (fileExt === "xlsx" || fileExt === "xls" || fileExt === "ods") {
          const XLSX = await import("xlsx");
          const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
          const loaded = workbook.SheetNames.map((name) => ({
            name: name,
            rows: XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, raw: false, defval: "" }),
          }));
          if (cancelled) return;
          setSheets(loaded);
        } else if (fileExt === "doc") {
          const text = await readDocText(file);
          if (cancelled) return;
          if (!text) throw new Error("No text");
          setSlides([text.split("\n")]);
        } else if (fileExt === "ppt") {
          const loaded = await readPptSlides(file);
          if (cancelled) return;
          if (loaded.length === 0) throw new Error("No text");
          setSlides(loaded);
        } else {
          const loaded = await readOpenDocumentSlides(file);
          if (cancelled) return;
          if (loaded.length === 0) throw new Error("No text");
          setSlides(loaded);
        }
        if (!cancelled) setStatus("ready");
      } catch (previewError) {
        console.log("Could not preview this Office file", previewError);
        if (!cancelled) setStatus("failed");
      }
    }

    showOfficeFile();
    return () => {
      cancelled = true;
    };
  }, [file, fileExt]);

  // Resize the preview without loading the document again
  useEffect(() => {
    if (status !== "ready") return;

    function fit() {
      const box = boxRef.current;
      if (box && (fileExt === "docx" || fileExt === "pptx")) {
        const content = box.querySelector(fileExt === "docx" ? ".docx-wrapper" : ".pptx-preview-wrapper");
        fitOfficeContent(box, content);
      }
      const sheetBox = sheetBoxRef.current;
      if (sheetBox) {
        fitOfficeContent(sheetBox, sheetBox.querySelector(".sheet-table"));
      }
    }

    fit();

    // Images and fonts can change the document size after it first appears
    const observer = new ResizeObserver(fit);
    const box = boxRef.current;
    if (box && !box.hidden) {
      observer.observe(box);
      const content = box.querySelector(fileExt === "docx" ? ".docx-wrapper" : ".pptx-preview-wrapper");
      if (content) observer.observe(content);
    }
    if (sheetBoxRef.current) {
      observer.observe(sheetBoxRef.current);
      const table = sheetBoxRef.current.querySelector(".sheet-table");
      if (table) observer.observe(table);
    }
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [status, file, fileExt, width, sheetIndex]);

  // Move the PowerPoint slides directly when the user scrolls or swipes
  useEffect(() => {
    if (fileExt !== "pptx" || status !== "ready" || !boxRef.current) return;
    const pane = boxRef.current.parentElement;
    if (!pane) return;

    let lastX = 0;
    let lastY = 0;
    let direction = "";

    function onWheel(event) {
      // Keep the browser's own zoom gestures
      if (event.ctrlKey || event.metaKey) return;
      let amount = event.deltaY;
      if (event.deltaMode === 1) amount = amount * 16;
      if (event.deltaMode === 2) amount = amount * pane.clientHeight;
      if (amount === 0) return;
      if (event.cancelable) event.preventDefault();
      pane.scrollTop = pane.scrollTop + amount;
    }

    function onTouchStart(event) {
      if (event.touches.length !== 1) {
        direction = "ignore";
        return;
      }
      lastX = event.touches[0].clientX;
      lastY = event.touches[0].clientY;
      direction = "";
    }

    function onTouchMove(event) {
      if (event.touches.length !== 1 || direction === "ignore" || direction === "horizontal") return;
      const x = event.touches[0].clientX;
      const y = event.touches[0].clientY;
      const dx = x - lastX;
      const dy = y - lastY;

      if (!direction) {
        if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
        direction = Math.abs(dy) >= Math.abs(dx) ? "vertical" : "horizontal";
        if (direction === "horizontal") return;
      }

      if (event.cancelable) {
        event.preventDefault();
        pane.scrollTop = pane.scrollTop - dy;
      }
      lastX = x;
      lastY = y;
    }

    pane.addEventListener("wheel", onWheel, { passive: false });
    pane.addEventListener("touchstart", onTouchStart, { passive: true });
    pane.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      pane.removeEventListener("wheel", onWheel);
      pane.removeEventListener("touchstart", onTouchStart);
      pane.removeEventListener("touchmove", onTouchMove);
    };
  }, [fileExt, status, file]);

  const isSlides = fileExt === "ppt" || fileExt === "odp";
  const sheet = sheets[sheetIndex];

  return (
    <div className="office-preview">
      {status === "loading" && <p className="muted">Loading...</p>}

      {status === "failed" && (
        <div className="doc-card">
          <span className="doc-badge">{fileExt.toUpperCase()}</span>
          <p className="muted small">This file could not be shown here. Download it to view it.</p>
          <button className="primary" onClick={onDownload}>
            <Icon name="download" size={16} /> Download file
          </button>
        </div>
      )}

      <div className="office-drawn" ref={boxRef} hidden={status !== "ready" || (fileExt !== "docx" && fileExt !== "pptx")}></div>

      {status === "ready" && slides.length > 0 && !isSlides && (
        <pre className="reader-text">{slides[0].join("\n")}</pre>
      )}

      {status === "ready" && slides.length > 0 && isSlides && slides.map((lines, index) => (
        <div className="office-slide" key={index}>
          <div className="fm">Slide {index + 1}</div>
          {lines.map((line, lineIndex) => <p key={lineIndex}>{line}</p>)}
        </div>
      ))}

      {status === "ready" && sheets.length > 0 && (
        <div className="office-sheets">
          {sheets.length > 1 && (
            <div className="sheet-tabs">
              {sheets.map((item, index) => (
                <button key={item.name} className={"chip" + (index === sheetIndex ? " active" : "")} onClick={() => setSheetIndex(index)}>
                  {item.name}
                </button>
              ))}
            </div>
          )}
          {sheet && (
            <div className="sheet-scroll" ref={sheetBoxRef}>
              <div className="office-scale">
                <table className="sheet-table">
                  <tbody>
                    {sheet.rows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {status === "ready" && (
        <div className="pager">
          <span></span>
          <button className="chip" onClick={onDownload}>
            <Icon name="download" size={16} /> Download file
          </button>
        </div>
      )}
    </div>
  );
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
        <OfficePreview file={file} fileExt={fileExt} width={width} onDownload={downloadFile} />
      )}
      {/* Old download-only card for Office files, replaced by the in-app Office preview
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
      */}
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
