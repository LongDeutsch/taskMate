import { createUnauthorizedError } from "../utils/errors.js";

/**
 * Auth máy trạm in hồ sơ — header X-Api-Key.
 * Ưu tiên PRINT_AGENT_API_KEY; nếu chưa đặt thì dùng MAIL_AGENT_API_KEY hoặc HOOKS_API_KEY.
 */
export function printAgentApiKeyAuth(req, res, next) {
  const configured = String(
    process.env.PRINT_AGENT_API_KEY ||
      process.env.MAIL_AGENT_API_KEY ||
      process.env.HOOKS_API_KEY ||
      ""
  ).trim();
  if (!configured) {
    return next(
      createUnauthorizedError(
        "PRINT_AGENT_API_KEY (hoặc MAIL_AGENT_API_KEY / HOOKS_API_KEY) chưa cấu hình trên server"
      )
    );
  }

  const headerKey = String(req.get("x-api-key") ?? "").trim();
  const bearer = String(req.get("authorization") ?? "");
  const bearerKey = bearer.toLowerCase().startsWith("bearer ")
    ? bearer.slice(7).trim()
    : "";
  const provided = headerKey || bearerKey;

  if (!provided || provided !== configured) {
    return next(createUnauthorizedError("Invalid or missing API key"));
  }

  req.agentId = String(req.get("x-agent-id") ?? "default-print-agent").trim() || "default-print-agent";
  next();
}
