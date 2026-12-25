import { Router } from "express";
import { authMiddleware } from "../middleware/auth.js";
import { printAgentApiKeyAuth } from "../middleware/printAgentAuth.js";
import * as printJobsController from "../controllers/printJobsController.js";

const router = Router();

/** Máy trạm — đặt trước /:id */
router.get("/agent/next", printAgentApiKeyAuth, printJobsController.claimNextPrintJob);
router.get("/agent/:id/file", printAgentApiKeyAuth, printJobsController.downloadPrintFile);
router.patch("/agent/:id", printAgentApiKeyAuth, printJobsController.agentUpdatePrintJob);

/** Người dùng TaskMate */
router.post(
  "/",
  authMiddleware,
  printJobsController.uploadPrintFileMiddleware,
  printJobsController.createPrintJob
);
router.get("/", authMiddleware, printJobsController.listMyPrintJobs);
router.post("/:id/cancel", authMiddleware, printJobsController.cancelPrintJob);

export default router;
