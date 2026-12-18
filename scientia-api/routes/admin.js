import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import pool, { ensureFileExtColumn, fileTypes, getMaterialExt } from "../db.js";
import requireAdmin from "../middleware/requireAdmin.js";
import { sendDriveFile, deleteDriveFile } from "../gdrive.js";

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
    await ensureFileExtColumn();
    const result = await pool.query("SELECT file_url, file_ext, title FROM materials WHERE id = $1", [
      req.params.id,
    ]);
    if (result.rows.length === 0 || !result.rows[0].file_url) {
      return res.status(404).json({ error: "File not found" });
    }
    // Files are stored on Google Drive as "gdrive:<file id>", or on this server's disk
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
      "courses.year AS year_of_study, materials.file_ext, materials.file_url " +
      "FROM materials " +
      "JOIN courses ON courses.id = materials.course_id " +
      "JOIN programmes ON programmes.id = courses.programme_id " +
      "JOIN universities ON universities.id = programmes.university_id " +
      "WHERE materials.status = 'pending' ORDER BY materials.updated_at"
  );
}

function getLiveMaterials() {
  return pool.query(
    "SELECT materials.id, materials.title, materials.type, materials.exam_year, " +
      "materials.file_size, materials.updated_at, courses.code, " +
      "universities.short_name AS university, programmes.name AS programme_name, " +
      "courses.year AS year_of_study, materials.file_ext, materials.file_url " +
      "FROM materials " +
      "JOIN courses ON courses.id = materials.course_id " +
      "JOIN programmes ON programmes.id = courses.programme_id " +
      "JOIN universities ON universities.id = programmes.university_id " +
      "WHERE materials.status = 'approved' ORDER BY courses.code, materials.updated_at DESC"
  );
}

function getSuggestions() {
  // Show open suggestions first, then the ones marked done (so they can be deleted)
  return pool.query("SELECT * FROM suggestions ORDER BY (status = 'done'), created_at DESC, id DESC");
}

// Everything the admin page and the admin bell need, in one request
router.get("/overview", async (req, res) => {
  try {
    await ensureFileExtColumn();
    const [pending, suggestions, live] = await Promise.all([getPendingUploads(), getSuggestions(), getLiveMaterials()]);
    // Tell the admin page which kind of file each one is (older materials count as PDF)
    for (const row of pending.rows.concat(live.rows)) {
      row.file_ext = getMaterialExt(row);
      delete row.file_url;
    }
    res.json({
      pending: pending.rows,
      live: live.rows,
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

// Remembers deleted material ids, so the phones' sync can remove them from the saved catalog
async function rememberDeletedMaterial(id) {
  await pool.query(
    "CREATE TABLE IF NOT EXISTS deleted_materials (id INTEGER PRIMARY KEY, deleted_at TIMESTAMP NOT NULL DEFAULT NOW())"
  );
}

// Admin deletes a material (pending, approved or rejected) and its stored file
router.delete("/materials/:id", async (req, res) => {
  try {
    const result = await pool.query("SELECT id, file_url FROM materials WHERE id = $1", [req.params.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Material not found" });
    }
    const materialId = result.rows[0].id;

    // Remember the id and delete the row together, so sync can tell the phones it is gone
    await rememberDeletedMaterial(materialId);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "INSERT INTO deleted_materials (id, deleted_at) VALUES ($1, NOW()) " +
          "ON CONFLICT (id) DO UPDATE SET deleted_at = NOW()",
        [materialId]
      );
      await client.query("DELETE FROM materials WHERE id = $1", [materialId]);
      await client.query("COMMIT");
    } catch (deleteError) {
      await client.query("ROLLBACK");
      throw deleteError;
    } finally {
      client.release();
    }

    // Remove the stored file too (if it is already gone, the material is still deleted)
    const fileUrl = result.rows[0].file_url || "";
    try {
      if (fileUrl.startsWith("gdrive:")) {
        await deleteDriveFile(fileUrl.slice("gdrive:".length));
      } else if (fileUrl && !fileUrl.startsWith("http")) {
        const filePath = path.join(uploadsFolder, path.basename(fileUrl));
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
    } catch (fileError) {
      console.error(fileError.message);
    }

    res.json({ ok: true, id: materialId });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not delete material" });
  }
});

export default router;
