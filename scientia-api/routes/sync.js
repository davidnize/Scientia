import express from "express";
import pool from "../db.js";

const router = express.Router();

router.get("/", async (req, res) => {
  try {
    const since = req.query.since || "1970-01-01 00:00:00";

    const timeResult = await pool.query("SELECT LOCALTIMESTAMP::text AS now");

    const universities = await pool.query("SELECT * FROM universities ORDER BY id");
    const schools = await pool.query("SELECT * FROM schools ORDER BY name");
    const programmes = await pool.query("SELECT * FROM programmes ORDER BY name");
    const courses = await pool.query("SELECT * FROM courses ORDER BY code");

    const materials = await pool.query(
      "SELECT id, title, type, exam_year, file_size, preview_url, course_id, updated_at " +
        "FROM materials WHERE status = 'approved' AND updated_at > $1",
      [since]
    );

    const removed = await pool.query(
      "SELECT id FROM materials WHERE status <> 'approved' AND updated_at > $1",
      [since]
    );

    // Materials the admin deleted are gone from the table, so their ids are kept in deleted_materials
    let deletedIds = [];
    try {
      const deleted = await pool.query("SELECT id FROM deleted_materials WHERE deleted_at > $1", [since]);
      deletedIds = deleted.rows.map((row) => row.id);
    } catch (deletedError) {
      // The table only exists after the admin has deleted a material
    }

    res.json({
      syncedAt: timeResult.rows[0].now,
      universities: universities.rows,
      schools: schools.rows,
      programmes: programmes.rows,
      courses: courses.rows,
      materials: materials.rows,
      removed: removed.rows.map((row) => row.id).concat(deletedIds),
    });
  } catch (error) {
    console.error(error.message);
    res.status(500).json({ error: "Could not sync" });
  }
});

export default router;
