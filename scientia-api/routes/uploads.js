import express from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import pool from "../db.js";
import { isDriveEnabled, uploadToDrive } from "../gdrive.js";

const router = express.Router();

const currentFolder = path.dirname(fileURLToPath(import.meta.url));
const uploadsFolder = path.join(currentFolder, "..", "uploads");
if (!fs.existsSync(uploadsFolder)) {
  fs.mkdirSync(uploadsFolder);
}

const storage = multer.diskStorage({
  destination: uploadsFolder,
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    cb(null, Date.now() + "-" + safeName);
  },
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === "application/pdf") {
      cb(null, true);
    } else {
      cb(new Error("Only PDF files are allowed"));
    }
  },
});

const typeNames = {
  exam: "Final Exam",
  test: "Test",
  tutorial: "Tutorial Sheet",
  notes: "Notes",
  memo: "Memo",
};

const uploadHits = {};
const UPLOAD_LIMIT = 10;
const UPLOAD_WINDOW_MS = 15 * 60 * 1000;

function limitUploads(req, res, next) {
  const now = Date.now();
  const ip = req.ip || "unknown";
  const recent = (uploadHits[ip] || []).filter((time) => now - time < UPLOAD_WINDOW_MS);

  if (recent.length >= UPLOAD_LIMIT) {
    return res.status(429).json({ error: "Too many uploads. Please wait a while and try again." });
  }

  recent.push(now);
  uploadHits[ip] = recent;
  next();
}

function isRealPdf(filePath) {
  const fd = fs.openSync(filePath, "r");
  const buffer = Buffer.alloc(4);
  const bytesRead = fs.readSync(fd, buffer, 0, 4, 0);
  fs.closeSync(fd);
  return bytesRead === 4 && buffer.toString("latin1") === "%PDF";
}

router.post("/", limitUploads, (req, res) => {
  upload.single("file")(req, res, async (uploadError) => {
    if (uploadError) {
      return res.status(400).json({ error: uploadError.message });
    }
    if (!req.file) {
      return res.status(400).json({ error: "Please choose a PDF file" });
    }

    if (!isRealPdf(req.file.path)) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: "This file is not a real PDF. Please choose a PDF file." });
    }

    const { university_id, school_id, programme_id, year_of_study, course_code, exam_year, type, title } = req.body;

    if (!/^\d+$/.test(university_id || "")) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: "Please choose a university" });
    }

    if (school_id && !/^\d+$/.test(school_id)) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: "Please choose a school" });
    }

    if (programme_id && !/^\d+$/.test(programme_id)) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: "Please choose a programme" });
    }

    if (year_of_study && !/^\d+$/.test(year_of_study)) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: "Please choose a year of study" });
    }

    if (!course_code || course_code.trim() === "") {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: "Please choose a course code" });
    }

    if (!Object.prototype.hasOwnProperty.call(typeNames, type)) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: "Type must be one of exam, test, tutorial, notes, memo" });
    }

    if (exam_year && (!/^\d{4}$/.test(exam_year) || Number(exam_year) < 1990 || Number(exam_year) > 2100)) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: "Year must be between 1990 and 2100" });
    }

    try {
      if (school_id) {
        const schoolResult = await pool.query(
          "SELECT id FROM schools WHERE id = $1 AND university_id = $2",
          [school_id, university_id]
        );
        if (schoolResult.rows.length === 0) {
          fs.unlinkSync(req.file.path);
          return res.status(400).json({ error: "This school does not belong to this university" });
        }
      }

      let sql =
        "SELECT courses.id FROM courses " +
        "JOIN programmes ON programmes.id = courses.programme_id " +
        "WHERE programmes.university_id = $1 " +
        "AND UPPER(REPLACE(courses.code, ' ', '')) = UPPER(REPLACE($2, ' ', ''))";
      const values = [university_id, course_code];

      if (school_id) {
        values.push(school_id);
        sql = sql + " AND programmes.school_id = $" + values.length;
      }

      if (programme_id) {
        values.push(programme_id);
        sql = sql + " AND courses.programme_id = $" + values.length;
      }

      if (year_of_study) {
        values.push(year_of_study);
        sql = sql + " AND courses.year = $" + values.length;
      }

      const courseResult = await pool.query(sql, values);

      if (courseResult.rows.length === 0) {
        fs.unlinkSync(req.file.path);
        return res.status(404).json({ error: "Course " + course_code + " was not found for this programme and year" });
      }

      if (courseResult.rows.length > 1) {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: "More than one programme has " + course_code + ". Please choose your programme and year of study." });
      }

      // When Google Drive is set up, save the PDF there instead of on this server's disk
      let fileUrl = req.file.filename;
      if (isDriveEnabled()) {
        try {
          const driveFileId = await uploadToDrive(req.file.path, req.file.filename);
          fileUrl = "gdrive:" + driveFileId;
        } finally {
          if (fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
          }
        }
      }

      const year = exam_year ? Number(exam_year) : null;
      let finalTitle = title;
      if (!finalTitle) {
        finalTitle = (year ? year + " " : "") + (typeNames[type] || "File");
      }

      const result = await pool.query(
        "INSERT INTO materials (title, type, exam_year, file_url, file_size, course_id, status) " +
          "VALUES ($1, $2, $3, $4, $5, $6, 'pending') " +
          "RETURNING id, title, type, exam_year, status, updated_at",
        [finalTitle, type, year, fileUrl, req.file.size, courseResult.rows[0].id]
      );

      res.status(201).json(result.rows[0]);
    } catch (error) {
      console.error(error.message);
      if (fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      res.status(500).json({ error: "Could not save the upload" });
    }
  });
});

router.get("/status", async (req, res) => {
  try {
    const ids = (req.query.ids || "")
      .split(",")
      .map((id) => Number(id))
      .filter((id) => id > 0);

    if (ids.length === 0) {
      return res.json([]);
    }

    const result = await pool.query(
      "SELECT materials.id, materials.title, materials.type, materials.exam_year, " +
        "materials.status, materials.updated_at, courses.code " +
        "FROM materials JOIN courses ON courses.id = materials.course_id " +
        "WHERE materials.id = ANY($1) ORDER BY materials.id DESC",
      [ids]
    );
    res.json(result.rows);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not get upload status" });
  }
});

export default router;
