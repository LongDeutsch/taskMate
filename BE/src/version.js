import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));

function readVersionFile(file) {
  try {
    const value = fs.readFileSync(file, "utf8").trim();
    return /^\d+\.\d+\.\d+$/.test(value) ? value : "";
  } catch {
    return "";
  }
}

/** Version sản phẩm. Ưu tiên BE/VERSION, sau đó VERSION ở thư mục gốc repo. */
export const APP_VERSION =
  readVersionFile(path.join(here, "..", "VERSION")) ||
  readVersionFile(path.join(here, "..", "..", "VERSION")) ||
  "0.0.0";
