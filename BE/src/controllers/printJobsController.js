import crypto from "crypto";
import multer from "multer";
import { PrintJob } from "../models/PrintJob.js";
import {
  createBadRequestError,
  createForbiddenError,
  createNotFoundError,
} from "../utils/errors.js";
import {
  deletePrintFile,
  readPrintFile,
  uploadPrintFile,
} from "../utils/printFileStorage.js";

export const MAX_PRINT_FILE_SIZE = 10 * 1024 * 1024;
const CLAIMED_STALE_MS = 2 * 60 * 1000;
const PRINTING_STALE_MS = 10 * 60 * 1000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PRINT_FILE_SIZE, files: 1 },
});

export function uploadPrintFileMiddleware(req, res, next) {
  upload.single("file")(req, res, (err) => {
    if (!err) return next();
    if (err.code === "LIMIT_FILE_SIZE") {
      return next(createBadRequestError("File tối đa 10MB"));
    }
    return next(createBadRequestError(err.message || "Không tải được file"));
  });
}

function newJobId() {
  return "pj-" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}

function iso(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : value;
}

function serialize(doc) {
  const d = typeof doc.toObject === "function" ? doc.toObject() : doc;
  return {
    id: d._id,
    status: d.status,
    userId: d.userId,
    userName: d.userName || "",
    fileName: d.fileName || "hoso.pdf",
    fileSize: d.fileSize || 0,
    fileFormat: d.fileFormat || "pdf",
    duplex: Boolean(d.duplex),
    landscape: Boolean(d.landscape),
    claimedBy: d.claimedBy || "",
    result: d.result || "",
    error: d.error || "",
    hasFile: Boolean(d.fileId),
    createdAt: iso(d.createdAt),
    updatedAt: iso(d.updatedAt),
    finishedAt: iso(d.finishedAt),
  };
}

function decodeFileName(name) {
  const raw = String(name || "hoso.pdf");
  let decoded = raw;
  const alreadyUnicode = [...raw].some((ch) => ch.charCodeAt(0) > 255);
  if (!alreadyUnicode) {
    try {
      const candidate = Buffer.from(raw, "latin1").toString("utf8");
      if (!candidate.includes("\uFFFD")) decoded = candidate;
    } catch {
      decoded = raw;
    }
  }
  const base = decoded.split(/[\\/]/).pop() || "hoso.pdf";
  return base.replace(/[\u0000-\u001f]/g, "").slice(0, 180) || "hoso.pdf";
}

function parseBooleanFlag(value) {
  const s = String(value ?? "").trim().toLowerCase();
  return s === "true" || s === "1" || s === "on" || s === "yes";
}

const FORMAT_BY_EXT = {
  ".pdf": "pdf",
  ".doc": "doc",
  ".docx": "docx",
};

const CONTENT_TYPE_BY_FORMAT = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

function extensionOf(fileName) {
  const lower = String(fileName || "").toLowerCase();
  const dot = lower.lastIndexOf(".");
  return dot >= 0 ? lower.slice(dot) : "";
}

function isPdf(buffer) {
  if (!buffer || buffer.length < 5) return false;
  const head = buffer.subarray(0, Math.min(buffer.length, 1024)).toString("latin1");
  return head.includes("%PDF-");
}

function isOleDoc(buffer) {
  if (!buffer || buffer.length < 8) return false;
  return (
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0 &&
    buffer[4] === 0xa1 &&
    buffer[5] === 0xb1 &&
    buffer[6] === 0x1a &&
    buffer[7] === 0xe1
  );
}

function isDocx(buffer) {
  if (!buffer || buffer.length < 4) return false;
  const zip = buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
  if (!zip) return false;
  const sample = buffer.subarray(0, Math.min(buffer.length, 64 * 1024)).toString("latin1");
  return sample.includes("word/") || sample.includes("[Content_Types].xml");
}

/** Nhận diện định dạng từ đuôi file và nội dung. Người dùng không cần chọn định dạng. */
function detectPrintFormat(fileName, buffer) {
  const format = FORMAT_BY_EXT[extensionOf(fileName)];
  if (!format) return null;
  if (format === "pdf" && isPdf(buffer)) return "pdf";
  if (format === "doc" && isOleDoc(buffer)) return "doc";
  if (format === "docx" && isDocx(buffer)) return "docx";
  return null;
}

async function removeStoredFile(job) {
  if (!job?.fileId) return;
  await deletePrintFile(job.fileId);
  await PrintJob.updateOne({ _id: job._id }, { $set: { fileId: null } });
}

async function recoverStaleJobs() {
  const now = Date.now();

  await PrintJob.updateMany(
    {
      status: "claimed",
      claimedAt: { $lt: new Date(now - CLAIMED_STALE_MS) },
    },
    {
      $set: {
        status: "queued",
        claimedBy: "",
        claimedAt: null,
        updatedAt: new Date(),
      },
    }
  );

  const stalePrinting = await PrintJob.find({
    status: "printing",
    printingStartedAt: { $lt: new Date(now - PRINTING_STALE_MS) },
  });
  for (const job of stalePrinting) {
    const updated = await PrintJob.findOneAndUpdate(
      { _id: job._id, status: "printing" },
      {
        $set: {
          status: "failed",
          error:
            "Máy trạm không báo kết quả in. Hãy kiểm tra máy in trước khi tải file lên để in lại.",
          finishedAt: new Date(),
          updatedAt: new Date(),
        },
      },
      { new: true }
    );
    if (updated) await removeStoredFile(updated);
  }
}

export async function createPrintJob(req, res, next) {
  try {
    const file = req.file;
    if (!file) throw createBadRequestError("Vui lòng chọn file PDF, DOC hoặc DOCX");

    const fileName = decodeFileName(file.originalname);
    const fileFormat = detectPrintFormat(fileName, file.buffer);
    if (!fileFormat) {
      throw createBadRequestError("Chỉ chấp nhận file PDF, DOC hoặc DOCX hợp lệ");
    }

    const fileId = await uploadPrintFile(
      file.buffer,
      fileName,
      CONTENT_TYPE_BY_FORMAT[fileFormat]
    );
    const now = new Date();
    let job;
    try {
      job = await PrintJob.create({
        _id: newJobId(),
        status: "queued",
        userId: req.user.id,
        userName: req.user.fullName || req.user.username || "",
        fileName,
        fileSize: file.size,
        fileFormat,
        fileId,
        duplex: parseBooleanFlag(req.body?.duplex),
        landscape: parseBooleanFlag(req.body?.landscape),
        createdAt: now,
        updatedAt: now,
      });
    } catch (err) {
      await deletePrintFile(fileId);
      throw err;
    }

    res.status(201).json({ success: true, data: serialize(job) });
  } catch (err) {
    next(err);
  }
}

export async function listMyPrintJobs(req, res, next) {
  try {
    await recoverStaleJobs();
    const jobs = await PrintJob.find({ userId: req.user.id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ success: true, data: jobs.map(serialize) });
  } catch (err) {
    next(err);
  }
}

export async function cancelPrintJob(req, res, next) {
  try {
    const job = await PrintJob.findOne({ _id: req.params.id, userId: req.user.id });
    if (!job) throw createNotFoundError("Không tìm thấy lệnh in");

    const updated = await PrintJob.findOneAndUpdate(
      { _id: job._id, userId: req.user.id, status: "queued" },
      {
        $set: {
          status: "cancelled",
          finishedAt: new Date(),
          updatedAt: new Date(),
        },
      },
      { new: true }
    );
    if (!updated) {
      throw createBadRequestError("Chỉ hủy được lệnh in đang chờ máy trạm");
    }
    await removeStoredFile(updated);
    updated.fileId = null;
    res.json({ success: true, data: serialize(updated) });
  } catch (err) {
    next(err);
  }
}

export async function claimNextPrintJob(req, res, next) {
  try {
    await recoverStaleJobs();
    const agentId = req.agentId || "default-print-agent";
    const now = new Date();
    const job = await PrintJob.findOneAndUpdate(
      { status: "queued", fileId: { $ne: null } },
      {
        $set: {
          status: "claimed",
          claimedBy: agentId,
          claimedAt: now,
          updatedAt: now,
        },
      },
      { sort: { createdAt: 1 }, new: true }
    );
    if (!job) return res.status(204).end();
    res.json({ success: true, data: serialize(job) });
  } catch (err) {
    next(err);
  }
}

async function findAgentJob(req) {
  const job = await PrintJob.findById(req.params.id);
  if (!job) throw createNotFoundError("Không tìm thấy lệnh in");
  if (job.claimedBy && job.claimedBy !== req.agentId) {
    throw createForbiddenError("Lệnh in đã được máy trạm khác nhận");
  }
  return job;
}

export async function downloadPrintFile(req, res, next) {
  try {
    const job = await findAgentJob(req);
    if (!["claimed", "printing"].includes(job.status)) {
      throw createBadRequestError("Lệnh in không còn ở trạng thái có thể tải file");
    }
    const buffer = await readPrintFile(job.fileId);
    if (!buffer) throw createNotFoundError("Không còn file của lệnh in");

    const format = job.fileFormat || "pdf";
    const safeName = `${job._id}.${format}`;
    res.setHeader("Content-Type", CONTENT_TYPE_BY_FORMAT[format] || "application/octet-stream");
    res.setHeader("Content-Length", String(buffer.length));
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function agentUpdatePrintJob(req, res, next) {
  try {
    const job = await findAgentJob(req);
    const status = String(req.body?.status ?? "");
    const result = String(req.body?.result ?? "").slice(0, 2000);
    const error = String(req.body?.error ?? "").slice(0, 2000);
    const now = new Date();

    // Máy trạm gửi lại cùng trạng thái khi lần báo trước đã tới server nhưng mất phản hồi.
    if (
      (job.status === "printing" && status === "printing") ||
      (job.status === "printed" && status === "printed") ||
      (job.status === "failed" && status === "failed")
    ) {
      return res.json({ success: true, data: serialize(job) });
    }

    const allowed = {
      claimed: ["printing", "failed"],
      printing: ["printed", "failed"],
    };
    if (!(allowed[job.status] || []).includes(status)) {
      throw createBadRequestError(
        `Không thể chuyển lệnh in từ ${job.status} sang ${status || "(trống)"}`
      );
    }

    const set = { status, updatedAt: now };
    if (status === "printing") set.printingStartedAt = now;
    if (status === "printed" || status === "failed") {
      set.finishedAt = now;
      set.result = result;
      set.error = status === "failed" ? error || "In thất bại" : "";
    }

    const updated = await PrintJob.findOneAndUpdate(
      { _id: job._id, status: job.status },
      { $set: set },
      { new: true }
    );
    if (!updated) throw createBadRequestError("Trạng thái lệnh in vừa thay đổi, vui lòng thử lại");

    if (status === "printed" || status === "failed") {
      await removeStoredFile(updated);
      updated.fileId = null;
    }

    res.json({ success: true, data: serialize(updated) });
  } catch (err) {
    next(err);
  }
}
