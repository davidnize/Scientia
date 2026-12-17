import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Document, Page, pdfjs } from "react-pdf";
import TopBar, { Icon } from "../components/TopBar";
import { formatSize } from "../components/FileRow";
import { getMaterial, getCourse } from "../db/localDb";
import { API_URL } from "../db/sync";
import { getFile, saveFile, deleteFile, isSaved } from "../storage/offlineFiles";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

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

  const material = getMaterial(materialId);
  const course = material ? getCourse(material.course_id) : null;

  useEffect(() => {
    async function loadFile() {
      // In admin mode always load the pending file from the server, not a file saved on the phone
      const savedFile = adminMode ? null : await getFile(materialId);
      if (savedFile) {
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
        setFile(await response.blob());
      } catch (loadError) {
        setError("Could not open this file.");
      }
    }
    loadFile();
  }, [materialId]);

  useEffect(() => {
    if (boxRef.current) setWidth(boxRef.current.clientWidth);
  }, [file]);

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

  return (
    <div className="page">
      <TopBar back crumb={course ? course.code : ""} showUpload={false} />

      <div className="stack">
        <div className="reader-head">
          <div>
            <div className="fn">{title}</div>
            {material && <div className="fm">PDF · {formatSize(material.file_size)}</div>}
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
          {file && (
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
        </div>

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
