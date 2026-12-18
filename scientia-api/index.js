import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import cors from "cors";

import catalogRoutes from "./routes/catalog.js";
import syncRoutes from "./routes/sync.js";
import uploadRoutes from "./routes/uploads.js";
import adminRoutes from "./routes/admin.js";
import pool from "./db.js";

const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
  res.json({ message: "Scientia API is running" });
});

app.use("/", catalogRoutes);
app.use("/sync", syncRoutes);
app.use("/uploads", uploadRoutes);
app.use("/admin", adminRoutes);

// Adds the CBU Lusaka Campus school, programmes and courses that are missing.
// The file only inserts missing rows, so running it on every start is safe.
async function seedCbuLusaka() {
  try {
    const currentFolder = path.dirname(fileURLToPath(import.meta.url));
    const sql = fs.readFileSync(path.join(currentFolder, "seed-cbu-lusaka.sql"), "utf8");
    await pool.query(sql);
    console.log("CBU Lusaka Campus catalog checked");
  } catch (error) {
    console.error("Could not add the CBU Lusaka Campus catalog:", error.message);
  }
}

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("Scientia API running on port " + PORT);
  seedCbuLusaka();
});
