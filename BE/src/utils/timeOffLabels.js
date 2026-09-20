import {
  scheduleOverallDateRange,
  serializeBusinessTripSchedule,
} from "./businessTripSchedule.js";
import { applyPlaceholders, escapeHtml, mergeMailTemplate, textToSimpleHtml } from "./mailTemplate.js";

const REASON_LABELS = {
  ANNUAL_LEAVE: "Nghỉ phép",
  WFH: "Work from home",
  LATE_ARRIVAL: "Xin đi trễ",
  EARLY_LEAVE: "Xin về sớm",
  BUSINESS_TRIP: "Công tác",
  OTHER: "Khác",
};

const SESSION_LABELS = {
  MORNING: "Sáng",
  AFTERNOON: "Chiều",
  FULL: "Cả ngày",
};

/** Cụm từ lý do trong nội dung email (sau "em gửi mail để"). */
const REASON_EMAIL_PHRASES = {
  ANNUAL_LEAVE: "xin nghỉ phép",
  WFH: "xin làm việc từ xa",
  LATE_ARRIVAL: "xin đi trễ",
  EARLY_LEAVE: "xin về sớm",
  BUSINESS_TRIP: "thông báo lịch công tác",
  OTHER: "gửi yêu cầu nghỉ/điều chỉnh lịch làm việc",
};

/** Tiêu đề email theo loại lý do. */
const REASON_EMAIL_SUBJECTS = {
  ANNUAL_LEAVE: "Đơn xin nghỉ phép",
  WFH: "Đề xuất làm việc từ xa",
  LATE_ARRIVAL: "Đơn xin đi trễ",
  EARLY_LEAVE: "Đơn xin về sớm",
  BUSINESS_TRIP: "Thông báo lịch công tác",
  OTHER: "Yêu cầu điều chỉnh lịch làm việc",
};

const SESSION_EMAIL_PHRASES = {
  MORNING: "trong buổi sáng",
  AFTERNOON: "trong buổi chiều",
  FULL: "cả ngày",
};

export function formatTimeOffReasonLabel(reason) {
  return REASON_LABELS[reason] ?? reason;
}

export function formatTimeOffSessionLabel(session) {
  return SESSION_LABELS[session] ?? session;
}

export function formatDateVi(isoDate) {
  const raw =
    isoDate instanceof Date ? isoDate.toISOString().slice(0, 10) : String(isoDate).slice(0, 10);
  const [y, m, d] = raw.split("-");
  if (!y || !m || !d) return raw;
  return `${d}/${m}/${y}`;
}

export function formatTimeOffReasonTitle(reason, reasonOther) {
  if (reason === "OTHER") return String(reasonOther ?? "").trim() || REASON_LABELS.OTHER;
  return REASON_LABELS[reason] ?? reason;
}

function normalizeIsoDate(value) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

/** Cụm từ lý do tự nhiên trong email; lý do mới fallback lịch sự. */
export function formatTimeOffReasonEmailPhrase(reason) {
  if (REASON_EMAIL_PHRASES[reason]) return REASON_EMAIL_PHRASES[reason];
  const label = formatTimeOffReasonLabel(reason);
  if (!label || label === reason) return "xin hỗ trợ về lịch làm việc";
  return `xin hỗ trợ về ${label.toLowerCase()}`;
}

export function formatTimeOffSessionEmailPhrase(session) {
  return SESSION_EMAIL_PHRASES[session] ?? "cả ngày";
}

export function formatTimeOffDateEmailPhrase(startDate, endDate) {
  const start = normalizeIsoDate(startDate);
  const end = normalizeIsoDate(endDate);
  const startVi = formatDateVi(start);
  if (start === end) return `trong ngày ${startVi}`;
  return `từ ngày ${startVi} đến ngày ${formatDateVi(end)}`;
}

function getEmailReasonSubjectPrefix(request) {
  const reason = request.reason;
  if (reason === "BUSINESS_TRIP") return "Cập nhật lịch công tác";
  let prefix = REASON_EMAIL_SUBJECTS[reason];
  if (!prefix) {
    const label = formatTimeOffReasonLabel(reason);
    prefix = label && label !== reason ? `Yêu cầu ${label.toLowerCase()}` : "Yêu cầu liên quan lịch làm việc";
  }
  return prefix;
}

function getRequestDateRangeForEmail(request) {
  if (request.reason === "BUSINESS_TRIP") {
    const schedule = serializeBusinessTripSchedule(request.businessTripSchedule ?? []);
    const { start, end } = scheduleOverallDateRange(schedule);
    return {
      start: start ?? normalizeIsoDate(request.startDate),
      end: end ?? normalizeIsoDate(request.endDate),
    };
  }
  return {
    start: normalizeIsoDate(request.startDate),
    end: normalizeIsoDate(request.endDate),
  };
}

/** Tiêu đề: {Lý do} - {Họ tên} - {ngày bắt đầu} [đến ngày {kết thúc}] */
export function formatTimeOffEmailSubject(request) {
  const name = String(request.userName ?? "").trim() || "Nhân viên";
  const prefix = getEmailReasonSubjectPrefix(request);
  const { start, end } = getRequestDateRangeForEmail(request);
  const startVi = formatDateVi(start);
  if (start === end) return `${prefix} - ${name} - ${startVi}`;
  return `${prefix} - ${name} - ${startVi} đến ngày ${formatDateVi(end)}`;
}

function formatEmailDateRangePhrase(startDate, endDate) {
  const start = normalizeIsoDate(startDate);
  const end = normalizeIsoDate(endDate);
  const startVi = formatDateVi(start);
  if (start === end) return `ngày ${startVi}`;
  return `từ ngày ${startVi} đến ngày ${formatDateVi(end)}`;
}

function sessionWord(session) {
  if (session === "MORNING") return "buổi sáng";
  if (session === "AFTERNOON") return "buổi chiều";
  return "";
}

/**
 * Cụm hành động sau "em gửi mail để …", ghép theo lý do + buổi + ngày.
 * - Nghỉ phép/WFH/khác: "nghỉ trong ngày …" (cả ngày) hoặc "nghỉ buổi sáng/chiều ngày …".
 * - Đi trễ/về sớm: "xin phép đi trễ/về sớm vào buổi sáng/chiều ngày …".
 */
export function buildTimeOffActionPhrase(reason, session, startDate, endDate) {
  const datePhrase = formatEmailDateRangePhrase(startDate, endDate);
  const single = normalizeIsoDate(startDate) === normalizeIsoDate(endDate);
  const sw = sessionWord(session);

  if (reason === "LATE_ARRIVAL" || reason === "EARLY_LEAVE") {
    const verb = reason === "LATE_ARRIVAL" ? "xin phép đi trễ" : "xin phép về sớm";
    return sw ? `${verb} vào ${sw} ${datePhrase}` : `${verb} vào ${datePhrase}`;
  }

  const verb =
    reason === "WFH"
      ? "làm việc từ xa"
      : reason === "OTHER"
        ? "điều chỉnh lịch làm việc"
        : "nghỉ";
  if (!sw) {
    return single ? `${verb} trong ${datePhrase}` : `${verb} ${datePhrase}`;
  }
  return `${verb} ${sw} ${datePhrase}`;
}

function formatScheduleRangeVi(item) {
  const start = formatDateVi(item.startDate);
  const end = formatDateVi(item.endDate);
  const startIso = normalizeIsoDate(item.startDate);
  const endIso = normalizeIsoDate(item.endDate);
  return startIso === endIso ? start : `${start} → ${end}`;
}

/** Plain text dòng lịch (fallback MIME text/plain). */
function formatScheduleLinePlain(item) {
  const range = formatScheduleRangeVi(item);
  return `- ${range} | ${item.staff} | ${item.location} | ${item.description}`;
}

/** Bảng HTML lịch công tác cho email client. */
export function formatBusinessTripScheduleTableHtml(schedule) {
  if (!Array.isArray(schedule) || schedule.length === 0) return "";
  const th =
    "padding:8px 10px;border:1px solid #cbd5e1;background:#f1f5f9;text-align:left;font-weight:600;color:#0f172a;";
  const td =
    "padding:8px 10px;border:1px solid #cbd5e1;color:#0f172a;vertical-align:top;";
  const rows = schedule
    .map(
      (item) => `<tr>
  <td style="${td}">${escapeHtml(formatScheduleRangeVi(item))}</td>
  <td style="${td}">${escapeHtml(item.staff ?? "")}</td>
  <td style="${td}">${escapeHtml(item.location ?? "")}</td>
  <td style="${td}">${escapeHtml(item.description ?? "")}</td>
</tr>`
    )
    .join("\n");
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:640px;font-size:14px;line-height:1.4;margin:12px 0;">
  <thead>
    <tr>
      <th style="${th}">Thời gian</th>
      <th style="${th}">Nhân sự</th>
      <th style="${th}">Địa điểm</th>
      <th style="${th}">Nội dung công việc</th>
    </tr>
  </thead>
  <tbody>
${rows}
  </tbody>
</table>`;
}

const SCHEDULE_HTML_TOKEN = "___SCHEDULE_TABLE_PLACEHOLDER___";

function businessTripBodyHtml(bodyTemplate, vars, schedule) {
  const withToken = applyPlaceholders(bodyTemplate, {
    ...vars,
    scheduleBlock: SCHEDULE_HTML_TOKEN,
  });
  const table = formatBusinessTripScheduleTableHtml(schedule);
  return withToken
    .split(SCHEDULE_HTML_TOKEN)
    .map((part, idx, arr) => {
      const chunk = textToSimpleHtml(String(part ?? "").trim());
      if (idx < arr.length - 1) return `${chunk}\n${table}`;
      return chunk;
    })
    .join("\n");
}

function buildBusinessTripEmailContent(request, fullName, mailTemplate) {
  const tpl = mergeMailTemplate(mailTemplate);
  const schedule = serializeBusinessTripSchedule(request.businessTripSchedule ?? []);
  const { start, end } = getRequestDateRangeForEmail(request);
  const datePhrase = formatEmailDateRangePhrase(start, end);
  const scheduleBlock = schedule.map((item) => formatScheduleLinePlain(item)).join("\n");
  const vars = {
    fullName,
    department: tpl.department,
    datePhrase,
    scheduleBlock,
    actionPhrase: "",
    details: "",
    detailsClause: "",
    dateRange: datePhrase,
    subjectPrefix: "",
  };
  const body = applyPlaceholders(tpl.businessBodyTemplate, vars);
  const text = [tpl.businessGreeting, "", body, "", tpl.closing, fullName].join("\n");
  const html = [
    `<p>${escapeHtml(tpl.businessGreeting)}</p>`,
    businessTripBodyHtml(tpl.businessBodyTemplate, vars, schedule).replace(
      escapeHtml(fullName),
      `<strong>${escapeHtml(fullName)}</strong>`
    ),
    `<p>${escapeHtml(tpl.closing)}<br>${escapeHtml(fullName)}</p>`,
  ].join("\n");

  return { text, html, subject: formatTimeOffEmailSubject(request) };
}

/**
 * Soạn nội dung email xin off (plain text + HTML).
 * @param request
 * @param mailTemplate optional user template
 */
export function buildTimeOffEmailContent(request, mailTemplate) {
  const fullName = String(request.userName ?? "").trim() || "Nhân viên";
  const tpl = mergeMailTemplate(mailTemplate);
  if (request.reason === "BUSINESS_TRIP") {
    return buildBusinessTripEmailContent(request, fullName, tpl);
  }
  const actionPhrase = buildTimeOffActionPhrase(
    request.reason,
    request.session,
    request.startDate,
    request.endDate
  );
  const extraDetails = String(request.details ?? "")
    .trim()
    .replace(/[.。\s]+$/u, "");
  const detailsClause = extraDetails ? ` vì nguyên nhân sau: ${extraDetails}` : "";
  const vars = {
    fullName,
    department: tpl.department,
    actionPhrase,
    details: extraDetails,
    detailsClause,
    datePhrase: formatTimeOffDateEmailPhrase(request.startDate, request.endDate),
    scheduleBlock: "",
    dateRange: formatTimeOffDateEmailPhrase(request.startDate, request.endDate),
    subjectPrefix: "",
  };
  const body = applyPlaceholders(tpl.bodyTemplate, vars);
  const text = [tpl.greeting, "", body, "", tpl.closing, fullName].join("\n");
  const html = [
    `<p>${escapeHtml(tpl.greeting)}</p>`,
    `<p>${escapeHtml(body).replace(
      escapeHtml(fullName),
      `<strong>${escapeHtml(fullName)}</strong>`
    )}</p>`,
    `<p>${escapeHtml(tpl.closing)}<br>${escapeHtml(fullName)}</p>`,
  ].join("\n");

  return { text, html, subject: formatTimeOffEmailSubject(request) };
}
