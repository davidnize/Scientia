import pg from "pg";

const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export default pool;

// Materials can be PDFs, slides, Word/Excel files, text or images. file_ext remembers which one
// (for example "pptx"). Older rows have no file_ext and are treated as PDF.
let fileExtColumnReady = null;

export function ensureFileExtColumn() {
  if (!fileExtColumnReady) {
    fileExtColumnReady = pool
      .query("ALTER TABLE materials ADD COLUMN IF NOT EXISTS file_ext TEXT")
      .catch((error) => {
        fileExtColumnReady = null;
        throw error;
      });
  }
  return fileExtColumnReady;
}

// The allowed file types, with the Content-Type each one is served as
export const fileTypes = {
  pdf: "application/pdf",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  odp: "application/vnd.oasis.opendocument.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  txt: "text/plain; charset=utf-8",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

// Works out a material's extension: the saved file_ext, or the extension of a file on disk,
// or "pdf" for older materials
export function getMaterialExt(material) {
  let ext = (material.file_ext || "").toLowerCase();
  const fileUrl = material.file_url || "";
  if (!ext && fileUrl && !fileUrl.startsWith("gdrive:") && !fileUrl.startsWith("http") && fileUrl.includes(".")) {
    ext = fileUrl.split(".").pop().toLowerCase();
  }
  if (!fileTypes[ext]) {
    ext = "pdf";
  }
  return ext;
}
