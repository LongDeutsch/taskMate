// File: src/shared/components/markdown-renderer.tsx
import { useMemo } from "react";
import { CheckSquare, User, Code2, Check, ShieldCheck } from "lucide-react";
import { cn } from "@/shared/lib/utils";

export type MarkdownRendererProps = {
  content: string;
  className?: string;
  interactive?: boolean;
  canStaffToggle?: boolean;
  canAdminToggle?: boolean;
  onToggleChecklist?: (newContent: string) => void;
};

type ParsedBlock =
  | { type: "heading"; level: number; text: string }
  | {
      type: "checklist";
      staffChecked: boolean;
      adminChecked: boolean;
      hasDoubleBox: boolean;
      text: string;
      lineIndex: number;
    }
  | { type: "bullet"; text: string; indent: number }
  | { type: "numbered"; num: string; text: string; indent: number }
  | { type: "quote"; text: string }
  | { type: "codeblock"; lang: string; lines: string[] }
  | { type: "assignee"; text: string; prefix: "=>" | "->" }
  | { type: "paragraph"; text: string };

/**
 * Format inline elements like **bold**, *italic*, `code`, and => Assignee
 */
function renderInlineText(text: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  const remaining = text;
  let keyIdx = 0;

  // Tokenize bold, italic, inline code, and => / -> assignee patterns
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|(=>|->)\s*[^,;.\n]+(?:,\s*[^,;.\n]+)*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(remaining)) !== null) {
    if (match.index > lastIndex) {
      parts.push(remaining.substring(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={`b-${keyIdx++}`} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={`i-${keyIdx++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={`c-${keyIdx++}`}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground ring-1 ring-border/50"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("=>") || token.startsWith("->")) {
      const isArrow = token.startsWith("=>") ? "=>" : "->";
      const name = token.substring(2).trim();
      parts.push(
        <span
          key={`a-${keyIdx++}`}
          className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 ring-1 ring-blue-200/70 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-900/60 mx-1 align-baseline"
        >
          <User className="size-3 shrink-0" />
          <span>{isArrow} {name}</span>
        </span>
      );
    } else {
      parts.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < remaining.length) {
    parts.push(remaining.substring(lastIndex));
  }

  return parts.length > 0 ? parts : text;
}

export function MarkdownRenderer({
  content,
  className,
  interactive = false,
  canStaffToggle = true,
  canAdminToggle = false,
  onToggleChecklist,
}: MarkdownRendererProps) {
  // Parse lines into blocks
  const { blocks, checklistStats, allLines } = useMemo(() => {
    if (!content) return { blocks: [], checklistStats: null, allLines: [] };
    const lines = content.split("\n");
    const parsed: ParsedBlock[] = [];
    let inCodeBlock = false;
    let codeLang = "";
    let codeLines: string[] = [];

    let totalChecklist = 0;
    let completedStaff = 0;
    let completedAdmin = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();

      // Code blocks ```
      if (trimmed.startsWith("```")) {
        if (inCodeBlock) {
          parsed.push({ type: "codeblock", lang: codeLang, lines: codeLines });
          inCodeBlock = false;
          codeLines = [];
          codeLang = "";
        } else {
          inCodeBlock = true;
          codeLang = trimmed.substring(3).trim();
          codeLines = [];
        }
        continue;
      }
      if (inCodeBlock) {
        codeLines.push(line);
        continue;
      }

      if (trimmed === "") {
        continue;
      }

      // Headings: #, ##, ###
      if (trimmed.startsWith("### ")) {
        parsed.push({ type: "heading", level: 3, text: trimmed.substring(4) });
        continue;
      }
      if (trimmed.startsWith("## ")) {
        parsed.push({ type: "heading", level: 2, text: trimmed.substring(3) });
        continue;
      }
      if (trimmed.startsWith("# ")) {
        parsed.push({ type: "heading", level: 1, text: trimmed.substring(2) });
        continue;
      }

      // 1. Double Checklist: - [Staff] [Admin] text or + / *
      const doubleCheckMatch = line.match(/^(\s*)[-+*]\s+\[([ xX])\]\s+\[([ xX])\]\s+(.*)$/);
      if (doubleCheckMatch) {
        const staffChecked = doubleCheckMatch[2].toLowerCase() === "x";
        const adminChecked = doubleCheckMatch[3].toLowerCase() === "x";
        totalChecklist++;
        if (staffChecked) completedStaff++;
        if (adminChecked) completedAdmin++;
        parsed.push({
          type: "checklist",
          staffChecked,
          adminChecked,
          hasDoubleBox: true,
          text: doubleCheckMatch[4],
          lineIndex: i,
        });
        continue;
      }

      // 2. Backward compatibility: Single Checklist - [ ] text
      const singleCheckMatch = line.match(/^(\s*)[-+*]\s+\[([ xX])\]\s+(.*)$/);
      if (singleCheckMatch) {
        const staffChecked = singleCheckMatch[2].toLowerCase() === "x";
        const adminChecked = false;
        totalChecklist++;
        if (staffChecked) completedStaff++;
        parsed.push({
          type: "checklist",
          staffChecked,
          adminChecked,
          hasDoubleBox: false,
          text: singleCheckMatch[3],
          lineIndex: i,
        });
        continue;
      }

      // Assignee line alone: => Tên hoặc -> Tên
      const assigneeMatch = line.match(/^(\s*)(=>|->)\s+(.*)$/);
      if (assigneeMatch) {
        parsed.push({
          type: "assignee",
          prefix: assigneeMatch[2] as "=>" | "->",
          text: assigneeMatch[3],
        });
        continue;
      }

      // Bullet List: - item or + item or * item
      const bulletMatch = line.match(/^(\s*)([-+*])\s+(.*)$/);
      if (bulletMatch) {
        const indent = Math.floor(bulletMatch[1].length / 2);
        parsed.push({
          type: "bullet",
          indent,
          text: bulletMatch[3],
        });
        continue;
      }

      // Numbered List: 1. item
      const numMatch = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
      if (numMatch) {
        const indent = Math.floor(numMatch[1].length / 2);
        parsed.push({
          type: "numbered",
          indent,
          num: numMatch[2],
          text: numMatch[3],
        });
        continue;
      }

      // Blockquote: > item
      if (trimmed.startsWith("> ")) {
        parsed.push({
          type: "quote",
          text: trimmed.substring(2),
        });
        continue;
      }

      // Regular paragraph
      parsed.push({
        type: "paragraph",
        text: line,
      });
    }

    if (inCodeBlock && codeLines.length > 0) {
      parsed.push({ type: "codeblock", lang: codeLang, lines: codeLines });
    }

    const stats =
      totalChecklist > 0
        ? {
            total: totalChecklist,
            completedStaff,
            percentStaff: Math.round((completedStaff / totalChecklist) * 100),
            completedAdmin,
            percentAdmin: Math.round((completedAdmin / totalChecklist) * 100),
          }
        : null;

    return { blocks: parsed, checklistStats: stats, allLines: lines };
  }, [content]);

  // Handle toggling Staff checkbox (Cột 1)
  const handleToggleStaff = (lineIndex: number) => {
    if (!interactive || !canStaffToggle || !onToggleChecklist || !allLines[lineIndex]) return;
    const lines = [...allLines];
    const targetLine = lines[lineIndex];

    // Case 1: Already has double box
    const doubleMatch = targetLine.match(/^(\s*[-+*]\s+)\[([ xX])\](\s+\[[ xX]\]\s+.*)$/);
    if (doubleMatch) {
      const isStaffChecked = doubleMatch[2].toLowerCase() === "x";
      const nextStaffBox = isStaffChecked ? "[ ]" : "[x]";
      lines[lineIndex] = `${doubleMatch[1]}${nextStaffBox}${doubleMatch[3]}`;
      onToggleChecklist(lines.join("\n"));
      return;
    }

    // Case 2: Single box (upgrade to double box)
    const singleMatch = targetLine.match(/^(\s*[-+*]\s+)\[([ xX])\]\s+(.*)$/);
    if (singleMatch) {
      const isStaffChecked = singleMatch[2].toLowerCase() === "x";
      const nextStaffBox = isStaffChecked ? "[ ]" : "[x]";
      lines[lineIndex] = `${singleMatch[1]}${nextStaffBox} [ ] ${singleMatch[3]}`;
      onToggleChecklist(lines.join("\n"));
    }
  };

  // Handle toggling Admin checkbox (Cột 2)
  const handleToggleAdmin = (lineIndex: number) => {
    if (!interactive || !canAdminToggle || !onToggleChecklist || !allLines[lineIndex]) return;
    const lines = [...allLines];
    const targetLine = lines[lineIndex];

    // Case 1: Already has double box
    const doubleMatch = targetLine.match(/^(\s*[-+*]\s+\[[ xX]\]\s+)\[([ xX])\](\s+.*)$/);
    if (doubleMatch) {
      const isAdminChecked = doubleMatch[2].toLowerCase() === "x";
      const nextAdminBox = isAdminChecked ? "[ ]" : "[x]";
      lines[lineIndex] = `${doubleMatch[1]}${nextAdminBox}${doubleMatch[3]}`;
      onToggleChecklist(lines.join("\n"));
      return;
    }

    // Case 2: Single box (upgrade to double box with Admin checked)
    const singleMatch = targetLine.match(/^(\s*[-+*]\s+)\[([ xX])\]\s+(.*)$/);
    if (singleMatch) {
      const staffBox = `[${singleMatch[2]}]`;
      lines[lineIndex] = `${singleMatch[1]}${staffBox} [x] ${singleMatch[3]}`;
      onToggleChecklist(lines.join("\n"));
    }
  };

  if (!content || content.trim() === "") {
    return <p className="italic text-muted-foreground text-sm">Chưa có mô tả.</p>;
  }

  return (
    <div className={cn("space-y-2.5 leading-relaxed text-sm text-foreground", className)}>
      {/* Checklist Dual Progress Bars */}
      {checklistStats && (
        <div className="mb-4 rounded-xl border border-border/80 bg-muted/30 p-3.5 space-y-3">
          {/* Header Summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-foreground flex items-center gap-1.5">
              <CheckSquare className="size-4 text-primary" />
              Tiến độ đầu việc ({checklistStats.total} mục)
            </span>
            <div className="flex items-center gap-3 text-[11.5px]">
              <span className="flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400">
                <span className="size-2 rounded-full bg-blue-600 dark:bg-blue-400" />
                Staff làm: {checklistStats.completedStaff}/{checklistStats.total} ({checklistStats.percentStaff}%)
              </span>
              <span className="flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                <span className="size-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                Admin duyệt: {checklistStats.completedAdmin}/{checklistStats.total} ({checklistStats.percentAdmin}%)
              </span>
            </div>
          </div>

          {/* Progress Bars: Dual track */}
          <div className="space-y-2">
            {/* Staff Progress */}
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  <span className="font-medium text-foreground">👷 Staff thực hiện</span>
                </span>
                <span className="font-semibold text-blue-600 dark:text-blue-400">{checklistStats.percentStaff}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-border/60">
                <div
                  className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-300 rounded-full"
                  style={{ width: `${checklistStats.percentStaff}%` }}
                />
              </div>
            </div>

            {/* Admin Progress */}
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  <span className="font-medium text-foreground">👑 Admin nghiệm thu</span>
                </span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">{checklistStats.percentAdmin}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-border/60">
                <div
                  className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300 rounded-full"
                  style={{ width: `${checklistStats.percentAdmin}%` }}
                />
              </div>
            </div>
          </div>

          {/* Legend guide */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/40 text-[11px] text-muted-foreground">
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="rounded bg-blue-500/10 text-blue-700 dark:text-blue-300 px-1.5 py-0.5 font-semibold ring-1 ring-blue-500/20">
                Cột 1: Staff làm
              </span>
              <span className="rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 font-semibold ring-1 ring-emerald-500/20">
                Cột 2: Admin duyệt
              </span>
            </div>
            <span className="italic text-[10.5px]">
              {canAdminToggle
                ? "Bạn có quyền Quản trị (Duyệt cả 2 cột)"
                : canStaffToggle
                ? "Bạn có thể tự tick Cột 1 (Staff làm)"
                : "Chế độ chỉ xem"}
            </span>
          </div>
        </div>
      )}

      {/* Render Blocks */}
      <div className="space-y-1.5">
        {blocks.map((block, idx) => {
          switch (block.type) {
            case "heading": {
              if (block.level === 1) {
                return (
                  <h2
                    key={idx}
                    className="pt-3 pb-1 text-base font-bold tracking-tight text-foreground border-b border-border/60 first:pt-0"
                  >
                    {renderInlineText(block.text)}
                  </h2>
                );
              }
              if (block.level === 2) {
                return (
                  <h3
                    key={idx}
                    className="pt-2 pb-0.5 text-sm font-bold text-foreground first:pt-0"
                  >
                    {renderInlineText(block.text)}
                  </h3>
                );
              }
              return (
                <h4
                  key={idx}
                  className="pt-2 text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400 first:pt-0"
                >
                  {renderInlineText(block.text)}
                </h4>
              );
            }

            case "checklist": {
              const isVerified = block.adminChecked;
              const isWaitingReview = block.staffChecked && !block.adminChecked;

              return (
                <div
                  key={idx}
                  className={cn(
                    "group flex items-start gap-2.5 py-1.5 px-2 rounded-lg transition-colors border border-transparent",
                    "hover:bg-muted/40 hover:border-border/40"
                  )}
                >
                  {/* Two Checkbox Buttons: Staff & Admin */}
                  <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                    {/* Box 1: Staff làm */}
                    <button
                      type="button"
                      disabled={!interactive || !canStaffToggle}
                      onClick={() => handleToggleStaff(block.lineIndex)}
                      aria-label="Staff hoàn thành"
                      title={
                        !canStaffToggle
                          ? "Bạn không có quyền đánh dấu mục này (Cần là Assignee hoặc Collaborator)"
                          : block.staffChecked
                          ? "Staff: Đã làm (Click để bỏ chọn)"
                          : "Staff: Chưa làm (Click để đánh dấu hoàn thành)"
                      }
                      className={cn(
                        "relative flex size-5 items-center justify-center rounded-md border-2 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 cursor-pointer",
                        block.staffChecked
                          ? "border-blue-600 bg-blue-600 text-white shadow-sm dark:border-blue-500 dark:bg-blue-500"
                          : "border-slate-400 bg-white text-transparent shadow-sm hover:border-blue-600 hover:bg-blue-50 dark:border-slate-500 dark:bg-slate-900 dark:hover:border-blue-400 dark:hover:bg-blue-950/40",
                        (!interactive || !canStaffToggle) &&
                          "cursor-not-allowed opacity-50 hover:border-slate-400 hover:bg-white dark:hover:border-slate-500 dark:hover:bg-slate-900"
                      )}
                    >
                      {block.staffChecked && <Check className="size-3.5 stroke-[3]" />}
                    </button>

                    {/* Box 2: Admin duyệt */}
                    <button
                      type="button"
                      disabled={!interactive || !canAdminToggle}
                      onClick={() => handleToggleAdmin(block.lineIndex)}
                      aria-label="Admin nghiệm thu"
                      title={
                        !canAdminToggle
                          ? "Chỉ Quản lý (Admin) mới có quyền duyệt nghiệm thu mục này"
                          : block.adminChecked
                          ? "Admin: Đã nghiệm thu (Click để hủy duyệt)"
                          : "Admin: Chưa nghiệm thu (Click để duyệt đạt)"
                      }
                      className={cn(
                        "relative flex size-5 items-center justify-center rounded-md border-2 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 cursor-pointer",
                        block.adminChecked
                          ? "border-emerald-600 bg-emerald-600 text-white shadow-sm dark:border-emerald-500 dark:bg-emerald-500"
                          : "border-slate-400 bg-white text-transparent shadow-sm hover:border-emerald-600 hover:bg-emerald-50 dark:border-slate-500 dark:bg-slate-900 dark:hover:border-emerald-400 dark:hover:bg-emerald-950/40",
                        (!interactive || !canAdminToggle) &&
                          "cursor-not-allowed opacity-50 hover:border-slate-400 hover:bg-white dark:hover:border-slate-500 dark:hover:bg-slate-900"
                      )}
                    >
                      {block.adminChecked && <ShieldCheck className="size-3.5 stroke-[2.5]" />}
                    </button>
                  </div>

                  {/* Content & Status Pill */}
                  <div className="flex-1 min-w-0 flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={cn(
                        "text-[13.5px] leading-relaxed break-words text-foreground",
                        isVerified && "line-through text-muted-foreground/80 dark:text-muted-foreground"
                      )}
                    >
                      {renderInlineText(block.text)}
                    </span>

                    {/* Status Pill Badge */}
                    <div className="shrink-0 flex items-center">
                      {isVerified ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/20">
                          <span className="size-1.5 rounded-full bg-emerald-500" />
                          Đã nghiệm thu
                        </span>
                      ) : isWaitingReview ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/20">
                          <span className="size-1.5 rounded-full bg-amber-500 animate-pulse" />
                          Chờ duyệt
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          <span className="size-1.5 rounded-full bg-muted-foreground/50" />
                          Đang làm
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            }

            case "assignee": {
              return (
                <div key={idx} className="my-1 flex items-center pl-6">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 ring-1 ring-blue-200/80 dark:bg-blue-950/70 dark:text-blue-300 dark:ring-blue-900/60 shadow-2xs">
                    <User className="size-3.5" />
                    <span>Phụ trách: {block.text}</span>
                  </span>
                </div>
              );
            }

            case "bullet": {
              return (
                <div
                  key={idx}
                  className="flex items-start gap-2 py-0.5"
                  style={{ paddingLeft: `${block.indent * 16}px` }}
                >
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground" />
                  <span className="flex-1 text-[13.5px] leading-relaxed break-words">
                    {renderInlineText(block.text)}
                  </span>
                </div>
              );
            }

            case "numbered": {
              return (
                <div
                  key={idx}
                  className="flex items-start gap-2 py-0.5"
                  style={{ paddingLeft: `${block.indent * 16}px` }}
                >
                  <span className="shrink-0 font-semibold text-xs text-muted-foreground min-w-4">
                    {block.num}.
                  </span>
                  <span className="flex-1 text-[13.5px] leading-relaxed break-words">
                    {renderInlineText(block.text)}
                  </span>
                </div>
              );
            }

            case "quote": {
              return (
                <blockquote
                  key={idx}
                  className="border-l-3 border-blue-500/70 bg-muted/30 py-1.5 pl-3 pr-2 text-xs italic text-muted-foreground rounded-r-md"
                >
                  {renderInlineText(block.text)}
                </blockquote>
              );
            }

            case "codeblock": {
              return (
                <div
                  key={idx}
                  className="my-2 overflow-hidden rounded-xl border border-border bg-slate-950 text-slate-100"
                >
                  {block.lang && (
                    <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/80 px-3 py-1 text-[11px] font-mono text-slate-400">
                      <span className="flex items-center gap-1.5">
                        <Code2 className="size-3.5" />
                        {block.lang}
                      </span>
                    </div>
                  )}
                  <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed">
                    <code>{block.lines.join("\n")}</code>
                  </pre>
                </div>
              );
            }

            case "paragraph":
            default: {
              return (
                <p key={idx} className="text-[13.5px] leading-relaxed break-words">
                  {renderInlineText(block.text)}
                </p>
              );
            }
          }
        })}
      </div>
    </div>
  );
}
