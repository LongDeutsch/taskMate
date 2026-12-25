import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
import { createForbiddenError, createUnauthorizedError } from "../utils/errors.js";

function isPasswordChangeExempt(req) {
  const url = String(req.originalUrl || "").split("?")[0];
  if (req.method === "POST" && url === "/api/auth/change-password") return true;
  if (req.method === "GET" && url === "/api/profile") return true;
  return false;
}

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret";

export async function authMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return next(createUnauthorizedError("Missing or invalid Authorization header"));
    }
    const token = authHeader.slice(7);
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.userId).select("-password").lean();
    if (!user) {
      return next(createUnauthorizedError("User not found"));
    }
    if (user.deletedAt) {
      return next(createUnauthorizedError("Account has been deleted"));
    }
    if (user.disabled) {
      return next(createUnauthorizedError("Account is disabled"));
    }
    const tokenVersion = decoded.tokenVersion ?? 0;
    if (tokenVersion !== (user.tokenVersion ?? 0)) {
      return next(createUnauthorizedError("Phiên đăng nhập đã hết hiệu lực. Vui lòng đăng nhập lại."));
    }
    const roleLabel = user.roleLabel ?? (user.role === "ADMIN" ? "ADMIN" : "STAFF");
    req.user = {
      id: user._id,
      username: user.username,
      role: user.role,
      roleLabel,
      fullName: user.fullName,
      mustChangePassword: !!user.mustChangePassword,
    };
    if (req.user.mustChangePassword && !isPasswordChangeExempt(req)) {
      return next(createForbiddenError("Bạn cần đổi mật khẩu trước khi tiếp tục."));
    }
    next();
  } catch (err) {
    if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
      return next(createUnauthorizedError("Invalid or expired token"));
    }
    next(err);
  }
}
