/**
 * Khôi phục tài khoản admin khi không còn admin nào đăng nhập được.
 *
 * Chạy:
 *   npm run recover-admin -- --username pm
 *
 * Chỉ đặt lại mật khẩu admin. Không xóa users/projects/tasks.
 */

import "dotenv/config";
import mongoose from "mongoose";
import { User } from "../src/models/User.js";
import { applyTemporaryPassword } from "../src/utils/tempPassword.js";

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const DB_NAME = process.env.DB_NAME || "taskmate";

function readUsername(argv) {
  const index = argv.indexOf("--username");
  if (index >= 0 && argv[index + 1]) return String(argv[index + 1]).trim();
  const named = argv.find((arg) => arg.startsWith("--username="));
  if (named) return named.slice("--username=".length).trim();
  return "";
}

function isAdminAccount(user) {
  return user.role === "ADMIN" || user.username === "pm";
}

async function recover() {
  const username = readUsername(process.argv.slice(2));
  if (!username) {
    console.error("Thiếu --username. Ví dụ: npm run recover-admin -- --username pm");
    process.exit(1);
  }

  await mongoose.connect(MONGODB_URI, { dbName: DB_NAME });
  const user = await User.findOne({ username });
  if (!user || user.deletedAt) {
    console.error("Không tìm thấy tài khoản admin:", username);
    process.exit(1);
  }
  if (!isAdminAccount(user)) {
    console.error("Chỉ khôi phục được tài khoản admin.");
    process.exit(1);
  }
  if (user.disabled) {
    console.error("Tài khoản đang bị vô hiệu hóa. Bật lại trước khi khôi phục mật khẩu.");
    process.exit(1);
  }

  const temporaryPassword = await applyTemporaryPassword(user);
  console.log("Đã đặt lại mật khẩu admin.");
  console.log("Username:", user.username);
  console.log("Mật khẩu tạm:", temporaryPassword);
  console.log("Đăng nhập bằng mật khẩu tạm, rồi đổi mật khẩu mới ngay.");
  console.log("Thời điểm:", new Date().toISOString());
}

recover()
  .catch((err) => {
    console.error("Khôi phục thất bại:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => {});
  });
