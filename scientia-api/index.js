import "dotenv/config";
import express from "express";
import cors from "cors";

import catalogRoutes from "./routes/catalog.js";
import syncRoutes from "./routes/sync.js";
import uploadRoutes from "./routes/uploads.js";
import adminRoutes from "./routes/admin.js";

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

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("Scientia API running on port " + PORT);
});
