#!/usr/bin/env node
/**
 * Đọc VERSION ở thư mục gốc và đồng bộ sang FE, BE, mail_system, print_system.
 * Chạy từ thư mục gốc repo: node scripts/sync-version.mjs
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const version = fs.readFileSync(path.join(root, "VERSION"), "utf8").trim();

if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(`VERSION không hợp lệ: "${version}". Cần dạng x.x.x, ví dụ 2.0.1`);
  process.exit(1);
}

function write(file, contents) {
  fs.writeFileSync(file, contents);
  console.log("updated", path.relative(root, file));
}

function setPackageVersion(file) {
  const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
  pkg.version = version;
  write(file, JSON.stringify(pkg, null, 2) + "\n");
}

write(path.join(root, "BE", "VERSION"), version + "\n");
write(path.join(root, "mail_system", "VERSION"), version + "\n");
write(path.join(root, "print_system", "VERSION"), version + "\n");
write(
  path.join(root, "FE", "src", "shared", "version.ts"),
  `/** Được tạo từ file VERSION ở thư mục gốc. Không sửa tay. */\nexport const APP_VERSION = "${version}";\n`
);

setPackageVersion(path.join(root, "FE", "package.json"));
setPackageVersion(path.join(root, "BE", "package.json"));
setPackageVersion(path.join(root, "mail_system", "package.json"));
setPackageVersion(path.join(root, "print_system", "package.json"));

console.log(`TaskMate version ${version}`);
