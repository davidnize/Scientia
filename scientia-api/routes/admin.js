import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import pool from "../db.js";
import requireAdmin from "../middleware/requireAdmin.js";
import { sendDriveFile } from "../gdrive.js";

const router = express.Router();

const currentFolder = path.dirname(fileURLToPath(import.meta.url));
const uploadsFolder = path.join(currentFolder, "..", "uploads");
const reportsFile = path.join(currentFolder, "..", "reports.log");

router.use(requireAdmin);

router.get("/check", (req, res) => {
  res.json({ ok: true });
});

router.get("/pending", async (req, res) => {
  try {
    const result = await getPendingUploads();
    res.json(result.rows);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not get pending uploads" });
  }
});

router.post("/materials/:id/approve", async (req, res) => {
  try {
    const result = await pool.query(
      "UPDATE materials SET status = 'approved', updated_at = NOW() WHERE id = $1 RETURNING id, status",
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Material not found" });
    }
    res.json(result.rows[0]);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not approve" });
  }
});

router.post("/materials/:id/reject", async (req, res) => {
  try {
    const result = await pool.query(
      "UPDATE materials SET status = 'rejected', updated_at = NOW() WHERE id = $1 RETURNING id, status",
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Material not found" });
    }
    res.json(result.rows[0]);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not reject" });
  }
});

router.get("/files/:id", async (req, res) => {
  try {
    const result = await pool.query("SELECT file_url FROM materials WHERE id = $1", [
      req.params.id,
    ]);
    if (result.rows.length === 0 || !result.rows[0].file_url) {
      return res.status(404).json({ error: "File not found" });
    }
    // Files are stored on Google Drive as "gdrive:<file id>", or on this server's disk
    const fileUrl = result.rows[0].file_url;

    if (fileUrl.startsWith("gdrive:")) {
      const driveFileId = fileUrl.slice("gdrive:".length);
      return await sendDriveFile(driveFileId, res);
    }

    if (fileUrl.startsWith("http")) {
      return res.redirect(fileUrl);
    }

    const filePath = path.join(uploadsFolder, path.basename(fileUrl));
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "File not found" });
    }
    res.sendFile(filePath);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not get file" });
  }
});

function readReports() {
  if (!fs.existsSync(reportsFile)) {
    return [];
  }
  const lines = fs.readFileSync(reportsFile, "utf8").split("\n").filter((line) => line);
  const reports = [];
  for (const line of lines) {
    try {
      const report = JSON.parse(line);
      if (report && typeof report === "object") {
        reports.push(report);
      }
    } catch (error) {
      continue;
    }
  }
  return reports.reverse();
}

router.get("/reports", (req, res) => {
  res.json(readReports());
});

function getPendingUploads() {
  return pool.query(
    "SELECT materials.id, materials.title, materials.type, materials.exam_year, " +
      "materials.file_size, materials.updated_at, courses.code, " +
      "universities.short_name AS university, programmes.name AS programme_name, " +
      "courses.year AS year_of_study " +
      "FROM materials " +
      "JOIN courses ON courses.id = materials.course_id " +
      "JOIN programmes ON programmes.id = courses.programme_id " +
      "JOIN universities ON universities.id = programmes.university_id " +
      "WHERE materials.status = 'pending' ORDER BY materials.updated_at"
  );
}

function getSuggestions() {
  // Show open suggestions first, then the ones marked done (so they can be deleted)
  return pool.query("SELECT * FROM suggestions ORDER BY (status = 'done'), created_at DESC, id DESC");
}

// Everything the admin page and the admin bell need, in one request
router.get("/overview", async (req, res) => {
  try {
    const [pending, suggestions] = await Promise.all([getPendingUploads(), getSuggestions()]);
    res.json({
      pending: pending.rows,
      reports: readReports(),
      suggestions: suggestions.rows,
    });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not load the admin page" });
  }
});


router.get("/suggestions", async (req, res) => {
  try {
    const result = await getSuggestions();
    res.json(result.rows);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not get suggestions" });
  }
});

router.post("/suggestions/:id/done", async (req, res) => {
  try {
    const result = await pool.query(
      "UPDATE suggestions SET status = 'done' WHERE id = $1 RETURNING id, status",
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Suggestion not found" });
    }
    res.json(result.rows[0]);
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not mark suggestion as done" });
  }
});

router.delete("/suggestions/:id", async (req, res) => {
  try {
    const result = await pool.query(
      "DELETE FROM suggestions WHERE id = $1 AND status = 'done' RETURNING id",
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Done suggestion not found" });
    }
    res.json({ id: result.rows[0].id, deleted: true });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not delete suggestion" });
  }
});

export default router;
