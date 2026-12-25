import { Router } from "express";
import { body } from "express-validator";
import { login, changePassword } from "../controllers/authController.js";
import { authMiddleware } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";

const router = Router();

router.post(
  "/login",
  validate([
    body("username").trim().notEmpty().withMessage("Username is required"),
    body("password").notEmpty().withMessage("Password is required"),
  ]),
  login
);

router.post(
  "/change-password",
  authMiddleware,
  validate([
    body("currentPassword").notEmpty().withMessage("Vui lòng nhập mật khẩu hiện tại"),
    body("newPassword")
      .isLength({ min: 8 })
      .withMessage("Mật khẩu mới cần ít nhất 8 ký tự"),
  ]),
  changePassword
);

export default router;
