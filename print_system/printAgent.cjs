/**
 * TaskMate Print System — agent máy trạm in hồ sơ.
 * Poll HTTP outbound tới TaskMate BE → tải PDF/DOC/DOCX → gọi in_file.ps1.
 *
 * Cấu hình: copy env.example → .env rồi sửa.
 * Chạy: npm start hoặc start.bat (Windows)
 */
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

try {
  const envPath = path.join(__dirname, ".env");
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const i = t.indexOf("=");
      if (i <= 0) continue;
      const k = t.slice(0, i).trim();
      let v = t.slice(i + 1).trim();
      if (
        (v.startsWith('"') && v.endsWith('"')) ||
        (v.startsWith("'") && v.endsWith("'"))
      ) {
        v = v.slice(1, -1);
      }
      if (process.env[k] === undefined) process.env[k] = v;
    }
  }
} catch {
  /* ignore */
}

const API_URL = String(process.env.TASKMATE_API_URL || "https://taskmate-be.onrender.com").replace(
  /\/$/,
  ""
);
const API_KEY = String(
  process.env.PRINT_AGENT_API_KEY ||
    process.env.MAIL_AGENT_API_KEY ||
    process.env.TASKMATE_API_KEY ||
    ""
).trim();
const AGENT_ID =
  String(process.env.PRINT_AGENT_ID || "").trim() ||
  `print-${os.hostname().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "station"}`;
const POLL_MS = Math.max(1500, Number(process.env.POLL_INTERVAL_MS || 3000) || 3000);
const PRINT_SCRIPT = String(
  process.env.PRINT_SCRIPT ||
    "C:\\Users\\Kiosk AI\\Desktop\\longpip\\mini_in_file\\in_file.ps1"
).trim();
const PRINTER_NAME = String(process.env.PRINTER_NAME || "Printer").trim() || "Printer";
const PRINT_TEMP_DIR =
  String(process.env.PRINT_TEMP_DIR || "").trim() || path.join(__dirname, "incoming");
const PRINT_TIMEOUT_MS = Math.max(
  30_000,
  Number(process.env.PRINT_TIMEOUT_MS || 180_000) || 180_000
);

function readAgentVersion() {
  try {
    const value = fs.readFileSync(path.join(__dirname, "VERSION"), "utf8").trim();
    if (/^\d+\.\d+\.\d+$/.test(value)) return value;
  } catch {
    /* ignore */
  }
  return "0.0.0";
}

const APP_VERSION = readAgentVersion();

function headers(extra = {}) {
  return {
    "X-Api-Key": API_KEY,
    "X-Agent-Id": AGENT_ID,
    ...extra,
  };
}

function describeError(err) {
  const message = err instanceof Error ? err.message : String(err);
  const cause = err && typeof err === "object" ? err.cause : null;
  if (!cause) return message;
  const detail = [cause.code, cause.message].filter(Boolean).join(" ");
  return detail && !message.includes(detail) ? `${message} (${detail})` : message;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Gọi lại khi mạng lỗi tạm thời hoặc server trả 5xx. */
async function fetchWithRetry(url, init, { attempts = 4, label = "request" } = {}) {
  let lastError;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, init);
      if (res.status >= 500 && i < attempts) {
        lastError = new Error(`${label}: HTTP ${res.status}`);
        console.warn(`[print_system] ${label} HTTP ${res.status}, thử lại lần ${i + 1}/${attempts}`);
      } else {
        return res;
      }
    } catch (err) {
      lastError = err;
      if (i < attempts) {
        console.warn(
          `[print_system] ${label} lỗi mạng: ${describeError(err)}, thử lại lần ${i + 1}/${attempts}`
        );
      }
    }
    await sleep(1000 * i);
  }
  throw new Error(`${label}: ${describeError(lastError)}`);
}

async function api(pathname, { method = "GET", body, retry = method === "GET" } = {}) {
  const init = {
    method,
    headers: headers(body ? { "Content-Type": "application/json" } : {}),
    body: body ? JSON.stringify(body) : undefined,
  };
  const url = `${API_URL}${pathname}`;
  const res = retry
    ? await fetchWithRetry(url, init, { label: `${method} ${pathname}` })
    : await fetch(url, init);
  if (res.status === 204) return { status: 204, data: null };
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { message: text };
  }
  if (!res.ok) {
    const msg = json?.message || json?.error || res.statusText || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return { status: res.status, data: json?.data ?? json };
}

function fileFormatOf(job) {
  const fromJob = String(job?.fileFormat || "").trim().toLowerCase();
  if (fromJob === "pdf" || fromJob === "doc" || fromJob === "docx") return fromJob;
  const name = String(job?.fileName || "").toLowerCase();
  if (name.endsWith(".docx")) return "docx";
  if (name.endsWith(".doc")) return "doc";
  return "pdf";
}

function isPdf(buffer) {
  return buffer.length >= 5 && buffer.subarray(0, 1024).toString("latin1").includes("%PDF-");
}

function isOleDoc(buffer) {
  return (
    buffer.length >= 8 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0 &&
    buffer[4] === 0xa1 &&
    buffer[5] === 0xb1 &&
    buffer[6] === 0x1a &&
    buffer[7] === 0xe1
  );
}

function isDocx(buffer) {
  if (buffer.length < 4) return false;
  const zip =
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
  if (!zip) return false;
  const sample = buffer.subarray(0, Math.min(buffer.length, 64 * 1024)).toString("latin1");
  return sample.includes("word/") || sample.includes("[Content_Types].xml");
}

function assertFileMatchesFormat(buffer, format) {
  if (format === "pdf" && isPdf(buffer)) return;
  if (format === "doc" && isOleDoc(buffer)) return;
  if (format === "docx" && isDocx(buffer)) return;
  throw new Error(`File tải về không đúng định dạng ${format.toUpperCase()}`);
}

async function downloadPrintFile(job) {
  const res = await fetchWithRetry(
    `${API_URL}/api/print-jobs/agent/${encodeURIComponent(job.id)}/file`,
    { headers: headers() },
    { label: `tải file ${job.id}` }
  );
  if (!res.ok) {
    const text = await res.text();
    let message = text;
    try {
      message = JSON.parse(text)?.message || text;
    } catch {
      /* plain text */
    }
    throw new Error(message || `Không tải được file (HTTP ${res.status})`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  assertFileMatchesFormat(buffer, fileFormatOf(job));
  return buffer;
}

async function report(jobId, body) {
  return api(`/api/print-jobs/agent/${encodeURIComponent(jobId)}`, {
    method: "PATCH",
    body,
    retry: true,
  });
}

function runPrintScript(inputFile, duplex, landscape) {
  const args = [
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-STA",
    "-File",
    PRINT_SCRIPT,
    "-InputFile",
    inputFile,
    "-Printer",
    PRINTER_NAME,
  ];
  if (landscape) args.push("-Landscape");
  if (duplex) args.push("-Duplex");

  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", args, {
      cwd: path.dirname(PRINT_SCRIPT),
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      reject(new Error(`Lệnh in quá thời gian ${Math.round(PRINT_TIMEOUT_MS / 1000)} giây`));
    }, PRINT_TIMEOUT_MS);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const output = [stdout.trim(), stderr.trim()].filter(Boolean).join("\n").trim();
      if (code !== 0) {
        reject(new Error(output || `in_file.ps1 thoát với mã ${code}`));
        return;
      }
      resolve(output);
    });
  });
}

function removeTemp(file) {
  try {
    if (file && fs.existsSync(file)) fs.unlinkSync(file);
  } catch (err) {
    console.warn("[print_system] không xóa được file tạm:", err instanceof Error ? err.message : err);
  }
}

async function processJob(job) {
  const id = String(job.id || "").replace(/[^a-zA-Z0-9_-]/g, "");
  if (!id) throw new Error("Lệnh in thiếu mã");

  fs.mkdirSync(PRINT_TEMP_DIR, { recursive: true });
  const format = fileFormatOf(job);
  // in_file.ps1 nhận diện PDF, DOC, DOCX theo đuôi của -InputFile.
  const inputFile = path.join(PRINT_TEMP_DIR, `${id}.${format}`);
  let printingStarted = false;
  let printedOk = false;

  try {
    const file = await downloadPrintFile(job);
    fs.writeFileSync(inputFile, file);
    console.info(
      "[print_system] downloaded",
      job.id,
      job.fileName,
      format,
      `${file.length} bytes`,
      job.duplex ? "duplex" : "simplex",
      job.landscape ? "landscape" : "portrait"
    );

    await report(job.id, { status: "printing" });
    printingStarted = true;

    const output = await runPrintScript(inputFile, Boolean(job.duplex), Boolean(job.landscape));
    printedOk = true;
    console.info("[print_system] printed", job.id, output || "(no output)");
    await report(job.id, { status: "printed", result: output || "OK" });
  } catch (err) {
    const msg = describeError(err);
    if (printedOk) {
      console.warn(
        "[print_system] đã gửi lệnh in nhưng không báo được kết quả về server:",
        job.id,
        msg
      );
      return;
    }
    console.warn("[print_system] failed", job.id, msg);
    try {
      await report(job.id, {
        status: "failed",
        error: printingStarted
          ? msg
          : `Không chuẩn bị được file in: ${msg}`,
      });
    } catch (reportErr) {
      console.warn(
        "[print_system] không báo được lỗi về server:",
        reportErr instanceof Error ? reportErr.message : reportErr
      );
    }
  } finally {
    removeTemp(inputFile);
  }
}

async function wake() {
  try {
    await fetch(`${API_URL}/api/ping`);
  } catch {
    /* ignore */
  }
}

async function tick() {
  // Không tự gọi lại yêu cầu nhận lệnh: nếu phản hồi bị mất, lần gọi lại có thể nhận thêm một lệnh khác.
  const { status, data } = await api("/api/print-jobs/agent/next", { retry: false });
  if (status === 204 || !data) return;
  console.info("[print_system] claimed", data.id, data.fileName);
  await processJob(data);
}

async function main() {
  if (!API_KEY) {
    console.error(
      "Thiếu PRINT_AGENT_API_KEY. Copy env.example → .env và điền key (trùng Render)."
    );
    process.exit(2);
  }
  if (!fs.existsSync(PRINT_SCRIPT)) {
    console.error("Không thấy script in:", PRINT_SCRIPT);
    console.error("Sửa PRINT_SCRIPT trong .env cho đúng đường dẫn in_file.ps1.");
    process.exit(2);
  }

  fs.mkdirSync(PRINT_TEMP_DIR, { recursive: true });
  console.info("[print_system] start");
  console.info("  Version :", APP_VERSION);
  console.info("  API     :", API_URL);
  console.info("  AgentId :", AGENT_ID);
  console.info("  Script  :", PRINT_SCRIPT);
  console.info("  Printer :", PRINTER_NAME);
  console.info("  Temp    :", PRINT_TEMP_DIR);
  console.info("  Poll    :", POLL_MS, "ms");

  await wake();

  while (true) {
    try {
      await tick();
    } catch (err) {
      console.warn("[print_system] tick error:", err instanceof Error ? err.message : err);
      await wake();
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
