import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import pool, { ensureFileExtColumn, fileTypes, getMaterialExt } from "../db.js";
import { sendDriveFile } from "../gdrive.js";

const router = express.Router();

const currentFolder = path.dirname(fileURLToPath(import.meta.url));
const uploadsFolder = path.join(currentFolder, "..", "uploads");
const reportsFile = path.join(currentFolder, "..", "reports.log");

router.get("/universities", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM universities ORDER BY id");
    res.json(result.rows);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not get universities" });
  }
});

router.get("/universities/:id/schools", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM schools WHERE university_id = $1 ORDER BY name",
      [req.params.id]
    );
    res.json(result.rows);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not get schools" });
  }
});

router.get("/schools/:id/programmes", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM programmes WHERE school_id = $1 ORDER BY name",
      [req.params.id]
    );
    res.json(result.rows);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not get programmes" });
  }
});

router.get("/universities/:id/programmes", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM programmes WHERE university_id = $1 ORDER BY name",
      [req.params.id]
    );
    res.json(result.rows);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not get programmes" });
  }
});

router.get("/programmes/:id/courses", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM courses WHERE programme_id = $1 AND year = $2 ORDER BY code",
      [req.params.id, req.query.year || 1]
    );
    res.json(result.rows);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not get courses" });
  }
});

router.get("/courses/search", async (req, res) => {
  try {
    const text = (req.query.q || "").replace(/\s/g, "");
    const result = await pool.query(
      "SELECT courses.*, programmes.name AS programme, universities.short_name AS university FROM courses " +
        "JOIN programmes ON programmes.id = courses.programme_id " +
        "JOIN universities ON universities.id = programmes.university_id " +
        "WHERE REPLACE(courses.code, ' ', '') ILIKE $1 OR courses.name ILIKE $1 " +
        "ORDER BY courses.code LIMIT 20",
      ["%" + text + "%"]
    );
    res.json(result.rows);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not search courses" });
  }
});

router.get("/courses/:id/materials", async (req, res) => {
  try {
    await ensureFileExtColumn();
    const result = await pool.query(
      // Also return papers uploaded for the same course code in other programmes at the same university
      "SELECT materials.id, materials.title, materials.type, materials.exam_year, materials.file_size, " +
        "materials.preview_url, materials.course_id, materials.updated_at, materials.file_ext " +
        "FROM materials " +
        "JOIN courses ON courses.id = materials.course_id " +
        "JOIN programmes ON programmes.id = courses.programme_id " +
        "JOIN courses AS wanted ON wanted.id = $1 " +
        "JOIN programmes AS wanted_programme ON wanted_programme.id = wanted.programme_id " +
        "WHERE materials.status = 'approved' " +
        "AND programmes.university_id = wanted_programme.university_id " +
        "AND UPPER(REPLACE(courses.code, ' ', '')) = UPPER(REPLACE(wanted.code, ' ', '')) " +
        "ORDER BY materials.exam_year DESC NULLS LAST, materials.id DESC",
      [req.params.id]
    );
    // Older materials without a saved file type count as PDF
    for (const row of result.rows) {
      row.file_ext = row.file_ext || "pdf";
    }
    res.json(result.rows);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not get materials" });
  }
});

router.get("/files/:id", async (req, res) => {
  try {
    await ensureFileExtColumn();
    const result = await pool.query(
      "SELECT file_url, file_ext, title FROM materials WHERE id = $1 AND status = 'approved'",
      [req.params.id]
    );

    if (result.rows.length === 0 || !result.rows[0].file_url) {
      return res.status(404).json({ error: "File not found" });
    }

    const fileUrl = result.rows[0].file_url;

    if (fileUrl.startsWith("gdrive:")) {
      const driveFileId = fileUrl.slice("gdrive:".length);
      const ext = getMaterialExt(result.rows[0]);
      return await sendDriveFile(driveFileId, res, fileTypes[ext], "material-" + req.params.id + "." + ext);
    }

    if (fileUrl.startsWith("http")) {
      return res.redirect(fileUrl);
    }

    const filePath = path.join(uploadsFolder, path.basename(fileUrl));
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "File not found" });
    }
    // Send the real file type and extension (PDF, PPTX, DOCX, image...)
    const ext = getMaterialExt(result.rows[0]);
    res.setHeader("Content-Type", fileTypes[ext]);
    res.setHeader("Content-Disposition", 'inline; filename="material-' + req.params.id + "." + ext + '"');
    res.sendFile(filePath);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not get file" });
  }
});

const reportHits = {};
const REPORT_LIMIT = 10;
const REPORT_WINDOW_MS = 15 * 60 * 1000;
const MAX_REASON_LENGTH = 500;

function limitReports(req, res, next) {
  const now = Date.now();
  const ip = req.ip || "unknown";
  const recent = (reportHits[ip] || []).filter((time) => now - time < REPORT_WINDOW_MS);

  if (recent.length >= REPORT_LIMIT) {
    return res.status(429).json({ error: "Too many reports. Please wait a while and try again." });
  }

  recent.push(now);
  reportHits[ip] = recent;
  next();
}

router.post("/reports", limitReports, (req, res) => {
  const { material_id, reason } = req.body;

  if (!material_id || !reason || typeof reason !== "string" || reason.trim() === "") {
    return res.status(400).json({ error: "material_id and reason are required" });
  }

  if (reason.length > MAX_REASON_LENGTH) {
    return res.status(400).json({ error: "Reason must be " + MAX_REASON_LENGTH + " characters or less" });
  }

  const report = {
    material_id: material_id,
    reason: reason,
    created_at: new Date().toISOString(),
  };

  fs.appendFileSync(reportsFile, JSON.stringify(report) + "\n");
  res.status(201).json({ message: "Thanks, we will check it" });
});

const suggestionHits = {};
const SUGGESTION_LIMIT = 5;
const SUGGESTION_WINDOW_MS = 15 * 60 * 1000;
const MAX_DETAILS_LENGTH = 1000;
const SUGGESTION_ABOUT = ["school", "programme", "course", "other"];
const SUGGESTION_ACTIONS = ["add", "remove", "fix"];

function limitSuggestions(req, res, next) {
  const now = Date.now();
  const ip = req.ip || "unknown";
  const recent = (suggestionHits[ip] || []).filter((time) => now - time < SUGGESTION_WINDOW_MS);

  if (recent.length >= SUGGESTION_LIMIT) {
    return res.status(429).json({ error: "Too many suggestions. Please wait a while and try again." });
  }

  recent.push(now);
  suggestionHits[ip] = recent;
  next();
}

router.post("/suggestions", limitSuggestions, async (req, res) => {
  const { about, action, university, details, contact } = req.body || {};

  if (!about || !action || !details || typeof details !== "string" || details.trim() === "") {
    return res.status(400).json({ error: "about, action and details are required" });
  }

  if (!SUGGESTION_ABOUT.includes(about) || !SUGGESTION_ACTIONS.includes(action)) {
    return res.status(400).json({ error: "about must be school, programme, course or other, and action must be add, remove or fix" });
  }

  if (details.length > MAX_DETAILS_LENGTH) {
    return res.status(400).json({ error: "Details must be " + MAX_DETAILS_LENGTH + " characters or less" });
  }

  try {
    await pool.query(
      "INSERT INTO suggestions (about, action, university, details, contact) VALUES ($1, $2, $3, $4, $5)",
      [about, action, university || null, details.trim(), contact || null]
    );
    res.status(201).json({ message: "Thanks! We'll review it." });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not save suggestion" });
  }
});

export default router;
