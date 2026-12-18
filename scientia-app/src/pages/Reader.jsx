import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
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

function Reader() {
  const { materialId } = useParams();
  const [searchParams] = useSearchParams();
  const adminMode = searchParams.get("admin") === "1";

  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [saved, setSaved] = useState(isSaved(materialId));
  const [width, setWidth] = useState(360);
  const boxRef = useRef(null);
  const [fileExt, setFileExt] = useState("");
  const [fileUrl, setFileUrl] = useState("");
  const [text, setText] = useState("");
  const [zoomed, setZoomed] = useState(false);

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
    if (boxRef.current) setWidth(boxRef.current.clientWidth);
  }, [file]);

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

  const isPdf = !fileExt || fileExt === "pdf";
  const isImage = imageExtensions.includes(fileExt);
  const isOffice = officeExtensions.includes(fileExt);

  return (
    <div className="page">
      <TopBar back crumb={course ? course.code : ""} showUpload={false} />

      <div className="stack">
        <div className="reader-head">
          <div>
            <div className="fn">{title}</div>
            {material && <div className="fm">{fileExt ? fileExt.toUpperCase() : fileTypeName(material)} · {formatSize(material.file_size)}</div>}
          </div>
          {!adminMode && file && (
            <button className="pill-btn" onClick={toggleSaved}>
              <Icon name={saved ? "trash" : "download"} size={16} />
              {saved ? "Remove from phone" : "Save offline"}
            </button>
          )}
        </div>

        <div className="reader" ref={boxRef}>
          {error && <p className="muted">{error}</p>}
          {!error && !file && <p className="muted">Loading...</p>}
          {file && isPdf && (
            <Document file={file} onLoadSuccess={(pdf) => setPages(pdf.numPages)}
              onLoadError={() => setError("This PDF could not be opened.")} loading="Loading...">
              {adminMode && pages > 0 ? (
                // Admin preview: show every page so the whole PDF can be scrolled through
                Array.from({ length: pages }, (item, index) => (
                  <Page key={index} pageNumber={index + 1} width={width} renderTextLayer={false} renderAnnotationLayer={false} />
                ))
              ) : (
                <Page pageNumber={page} width={width} renderTextLayer={false} renderAnnotationLayer={false} />
              )}
            </Document>
          )}
          {file && isImage && (
            <img
              className={"reader-img" + (zoomed ? " zoomed" : "")}
              src={fileUrl}
              alt={title}
              onClick={() => setZoomed(!zoomed)}
            />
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
        </div>

        {file && (isImage || fileExt === "txt") && (
          <div className="pager">
            {isImage ? (
              <button className="chip" onClick={() => setZoomed(!zoomed)}>{zoomed ? "Zoom out" : "Zoom in"}</button>
            ) : (
              <span></span>
            )}
            <button className="chip" onClick={downloadFile}>
              <Icon name="download" size={16} /> Download file
            </button>
          </div>
        )}

        {pages > 0 && !adminMode && (
          <div className="pager">
            <button className="chip" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span className="muted small">Page {page} of {pages}</span>
            <button className="chip" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        )}
      </div>
    </div>
  );
}

export default Reader;
