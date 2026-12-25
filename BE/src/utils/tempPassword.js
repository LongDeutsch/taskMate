import crypto from "crypto";
import bcrypt from "bcrypt";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** Mật khẩu tạm dễ đọc, đủ dài để đăng nhập một lần. */
export function generateTempPassword(length = 10) {
  const bytes = crypto.randomBytes(length);
  let password = "";
  for (let i = 0; i < length; i++) {
    password += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return password;
}

/** Ghi mật khẩu tạm đã hash, hủy phiên cũ, bắt đổi mật khẩu ở lần đăng nhập tới. */
export async function applyTemporaryPassword(user) {
  const temporaryPassword = generateTempPassword();
  user.password = await bcrypt.hash(temporaryPassword, 12);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  user.mustChangePassword = true;
  await user.save();
  return temporaryPassword;
}
