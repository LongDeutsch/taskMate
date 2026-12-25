import mongoose from "mongoose";
import { GridFSBucket, ObjectId } from "mongodb";
import { Readable } from "stream";

const BUCKET = "printFiles";

function bucket() {
  const db = mongoose.connection.db;
  if (!db) throw new Error("DB not ready");
  return new GridFSBucket(db, { bucketName: BUCKET });
}

export function uploadPrintFile(buffer, filename, contentType = "application/octet-stream") {
  return new Promise((resolve, reject) => {
    const stream = bucket().openUploadStream(filename, {
      contentType,
    });
    stream.on("error", reject);
    stream.on("finish", () => resolve(stream.id));
    Readable.from(buffer).pipe(stream);
  });
}

export async function readPrintFile(fileId) {
  if (!fileId) return null;
  const id = fileId instanceof ObjectId ? fileId : new ObjectId(String(fileId));
  const files = await bucket().find({ _id: id }).toArray();
  if (files.length === 0) return null;

  const chunks = [];
  const stream = bucket().openDownloadStream(id);
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

export async function deletePrintFile(fileId) {
  if (!fileId) return;
  const id = fileId instanceof ObjectId ? fileId : new ObjectId(String(fileId));
  try {
    await bucket().delete(id);
  } catch (err) {
    if (!String(err?.message ?? "").includes("File not found")) throw err;
  }
}
