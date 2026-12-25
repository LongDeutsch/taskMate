import express from "express";
import cors from "cors";
import { corsOptions } from "./config/cors.js";
import path from "path";
import { fileURLToPath } from "url";
import authRoutes from "./routes/authRoutes.js";
import projectRoutes from "./routes/projectRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import taskRoutes from "./routes/taskRoutes.js";
import profileRoutes from "./routes/profileRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import timeOffRoutes from "./routes/timeOffRoutes.js";
import bugReportRoutes from "./routes/bugReportRoutes.js";
import birthdayRoutes from "./routes/birthdayRoutes.js";
import hooksRoutes from "./routes/hooksRoutes.js";
import mailJobsRoutes from "./routes/mailJobsRoutes.js";
import printJobsRoutes from "./routes/printJobsRoutes.js";
import * as userController from "./controllers/userController.js";
import { APP_VERSION } from "./version.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { checkDatabase } from "./config/database.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.use(cors(corsOptions));
app.options("*", cors(corsOptions));
app.use(express.json());
app.use("/avatars", express.static(path.join(__dirname, "..", "uploads", "avatars")));

/** Avatar công khai — <img src> không gửi Authorization header */
app.get("/api/users/:id/avatar", userController.getUserAvatar);

app.use("/api/auth", authRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/users", userRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/time-off", timeOffRoutes);
app.use("/api/bug-reports", bugReportRoutes);
app.use("/api/birthdays", birthdayRoutes);
/** Webhook ngoài (crawl/job) — auth bằng X-Api-Key / HOOKS_API_KEY */
app.use("/api/hooks", hooksRoutes);
/** Xin off → MailJob → máy trạm poll / gửi SMTP */
app.use("/api/mail-jobs", mailJobsRoutes);
/** In hồ sơ → PrintJob → máy trạm poll / gọi in_file.ps1 */
app.use("/api/print-jobs", printJobsRoutes);

/** Wake Render — path /api/ping tránh ad-blocker chặn /health/live */
app.get("/api/ping", (req, res) => {
  res.json({ success: true, message: "ok", version: APP_VERSION });
});

app.get("/health/live", (req, res) => {
  res.json({ success: true, message: "alive", version: APP_VERSION });
});

app.get("/health", async (req, res) => {
  const check = await checkDatabase();
  if (!check.ok) {
    return res.status(503).json({ success: false, message: "DB not ready", error: check.message });
  }
  res.json({
    success: true,
    message: "ok",
    version: APP_VERSION,
    db: check.dbName,
    usersCount: check.usersCount,
  });
});

app.use(errorHandler);

export default app;
