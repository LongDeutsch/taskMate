import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
import { createBadRequestError, createUnauthorizedError } from "../utils/errors.js";
import { formatPublicUser } from "../utils/userFormat.js";

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret";
const JWT_EXPIRES = process.env.JWT_EXPIRES || "1d";

export async function login(req, res, next) {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ username }).lean();
    if (!user) {
      return next(createUnauthorizedError("Invalid username or password"));
    }
    if (user.deletedAt) {
      return next(createUnauthorizedError("Account has been deleted"));
    }
    if (user.disabled) {
      return next(createUnauthorizedError("Account is disabled"));
    }
    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      return next(createUnauthorizedError("Invalid username or password"));
    }
    const token = jwt.sign(
      {
        userId: user._id,
        username: user.username,
        role: user.role,
        tokenVersion: user.tokenVersion ?? 0,
      },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES }
    );
    res.status(200).json({
      success: true,
      data: {
        user: formatPublicUser(user),
        token,
      },
    });
  } catch (err) {
    next(err);
  }
}

const MIN_PASSWORD_LENGTH = 8;

export async function changePassword(req, res, next) {
  try {
    const currentPassword = String(req.body?.currentPassword ?? "");
    const newPassword = String(req.body?.newPassword ?? "");

    if (!currentPassword || !newPassword) {
      return next(createBadRequestError("Vui lòng nhập mật khẩu hiện tại và mật khẩu mới"));
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return next(createBadRequestError(`Mật khẩu mới cần ít nhất ${MIN_PASSWORD_LENGTH} ký tự`));
    }
    if (newPassword === currentPassword) {
      return next(createBadRequestError("Mật khẩu mới phải khác mật khẩu hiện tại"));
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return next(createUnauthorizedError("User not found"));
    }

    const match = await bcrypt.compare(currentPassword, user.password);
    if (!match) {
      return next(createBadRequestError("Mật khẩu hiện tại không đúng"));
    }

    user.password = await bcrypt.hash(newPassword, 12);
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    user.mustChangePassword = false;
    await user.save();

    const token = jwt.sign(
      {
        userId: user._id,
        username: user.username,
        role: user.role,
        tokenVersion: user.tokenVersion,
      },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES }
    );

    res.json({
      success: true,
      data: {
        token,
        user: formatPublicUser(user.toObject()),
      },
    });
  } catch (err) {
    next(err);
  }
}
