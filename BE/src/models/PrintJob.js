import mongoose from "mongoose";

export const PRINT_JOB_STATUSES = [
  "queued",
  "claimed",
  "printing",
  "printed",
  "failed",
  "cancelled",
];

export const PRINT_FILE_FORMATS = ["pdf", "doc", "docx"];

/**
 * Lệnh in từ module "In hồ sơ".
 * Máy trạm poll HTTP outbound, tải file và gọi in_file.ps1.
 */
const printJobSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    status: {
      type: String,
      enum: PRINT_JOB_STATUSES,
      default: "queued",
      index: true,
    },
    userId: { type: String, required: true, index: true },
    userName: { type: String, default: "" },
    fileName: { type: String, default: "hoso.pdf" },
    fileSize: { type: Number, default: 0 },
    /** Định dạng máy trạm dùng để lưu file tạm: pdf, doc hoặc docx */
    fileFormat: {
      type: String,
      enum: PRINT_FILE_FORMATS,
      default: "pdf",
    },
    /** GridFS file id trong bucket printFiles */
    fileId: { type: mongoose.Schema.Types.ObjectId, default: null },
    duplex: { type: Boolean, default: false },
    landscape: { type: Boolean, default: false },
    claimedBy: { type: String, default: "" },
    claimedAt: { type: Date, default: null },
    printingStartedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    result: { type: String, default: "" },
    error: { type: String, default: "" },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  { timestamps: false, id: false }
);

printJobSchema.index({ status: 1, createdAt: 1 });
printJobSchema.index({ userId: 1, createdAt: -1 });

export const PrintJob = mongoose.model("PrintJob", printJobSchema);
