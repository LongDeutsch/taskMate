import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Loader2, Printer, Upload, X } from "lucide-react";
import {
  cancelPrintJob,
  createPrintJob,
  getPrintJobs,
  type PrintJobItem,
  type PrintJobStatus,
} from "@/shared/api";
import { PageHeader } from "@/app/components/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";

const MAX_SIZE = 10 * 1024 * 1024;

const STATUS_LABEL: Record<PrintJobStatus, string> = {
  queued: "Đang chờ máy trạm",
  claimed: "Máy trạm đã nhận",
  printing: "Đang in",
  printed: "Đã chuyển tới máy in",
  failed: "Lỗi",
  cancelled: "Đã hủy",
};

const STATUS_CLASS: Record<PrintJobStatus, string> = {
  queued: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:ring-amber-900",
  claimed: "bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:ring-blue-900",
  printing: "bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:ring-blue-900",
  printed: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:ring-emerald-900",
  failed: "bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/40 dark:text-red-300 dark:ring-red-900",
  cancelled: "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700",
};

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString("vi-VN");
  } catch {
    return iso;
  }
}

function fileFormatOf(file: File): "pdf" | "doc" | "docx" | null {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) return "pdf";
  if (name.endsWith(".docx")) return "docx";
  if (name.endsWith(".doc")) return "doc";
  return null;
}

function validatePrintFile(file: File): string | null {
  if (!fileFormatOf(file)) return "Chỉ chấp nhận file PDF, DOC hoặc DOCX";
  if (file.size === 0) return "File đang trống";
  if (file.size > MAX_SIZE) return "File tối đa 10MB";
  return null;
}

export function PrintDocumentsPage() {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [duplex, setDuplex] = useState(false);
  const [landscape, setLandscape] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const { data: jobs = [], isLoading, isError, error } = useQuery({
    queryKey: ["print-jobs"],
    queryFn: getPrintJobs,
    refetchInterval: (query) => {
      const list = query.state.data ?? [];
      const pending = list.some((job) =>
        ["queued", "claimed", "printing"].includes(job.status)
      );
      return pending ? 3000 : 15000;
    },
  });

  useEffect(() => {
    if (!file || fileFormatOf(file) !== "pdf") {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function chooseFile(next: File | undefined) {
    if (!next) return;
    const invalid = validatePrintFile(next);
    if (invalid) {
      setFile(null);
      setFileError(invalid);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setFileError(null);
    setFile(next);
  }

  function clearFile() {
    setFile(null);
    setFileError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  const createMutation = useMutation({
    mutationFn: () => {
      if (!file) throw new Error("Vui lòng chọn file PDF, DOC hoặc DOCX");
      return createPrintJob(file, duplex, landscape);
    },
    onSuccess: (job) => {
      queryClient.invalidateQueries({ queryKey: ["print-jobs"] });
      clearFile();
      setDuplex(false);
      setLandscape(false);
      toast.success(`Đã gửi lệnh in ${job.fileName}. Máy trạm sẽ nhận và in file.`);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Không gửi được lệnh in";
      setFileError(msg);
      toast.error(msg);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => cancelPrintJob(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["print-jobs"] });
      toast.success("Đã hủy lệnh in");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Không hủy được lệnh in");
      queryClient.invalidateQueries({ queryKey: ["print-jobs"] });
    },
  });

  return (
    <div className="w-full min-w-0 space-y-6 pb-28 md:pb-6">
      <PageHeader
        title="In hồ sơ"
        subtitle="Tải file PDF, DOC hoặc DOCX lên để máy trạm in ra giấy A4"
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Printer className="size-5 text-blue-600" />
              File cần in
            </CardTitle>
            <CardDescription>
              Nhận file PDF, DOC và DOCX. Hệ thống tự nhận diện định dạng. Tối đa 10MB.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  inputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                chooseFile(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                "flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors",
                dragging
                  ? "border-blue-500 bg-blue-50 dark:bg-blue-950/30"
                  : "border-border bg-muted/30 hover:border-blue-400 hover:bg-muted/50"
              )}
            >
              <Upload className="size-8 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">
                Kéo thả file vào đây hoặc bấm để chọn
              </p>
              <p className="text-xs text-muted-foreground">PDF, DOC, DOCX · tối đa 10MB</p>
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="hidden"
                onChange={(e) => chooseFile(e.target.files?.[0])}
              />
            </div>

            {file && (
              <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2">
                <FileText className="size-5 shrink-0 text-red-600" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{file.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatSize(file.size)}
                    {fileFormatOf(file) ? ` · ${fileFormatOf(file)?.toUpperCase()}` : ""}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Bỏ file đã chọn"
                  onClick={clearFile}
                  disabled={createMutation.isPending}
                >
                  <X className="size-4" />
                </Button>
              </div>
            )}

            {fileError && <p className="text-sm text-red-600 dark:text-red-400">{fileError}</p>}

            <fieldset className="space-y-2" disabled={createMutation.isPending}>
              <legend className="mb-2 text-sm font-medium">Chiều in</legend>
              <div className="grid grid-cols-2 gap-2">
                <label
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2",
                    !landscape
                      ? "border-blue-500 bg-blue-50 dark:bg-blue-950/40"
                      : "border-border"
                  )}
                >
                  <input
                    type="radio"
                    name="print-orientation"
                    className="size-4 accent-blue-600"
                    checked={!landscape}
                    onChange={() => setLandscape(false)}
                  />
                  <span className="text-sm font-medium">In dọc</span>
                </label>
                <label
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2",
                    landscape
                      ? "border-blue-500 bg-blue-50 dark:bg-blue-950/40"
                      : "border-border"
                  )}
                >
                  <input
                    type="radio"
                    name="print-orientation"
                    className="size-4 accent-blue-600"
                    checked={landscape}
                    onChange={() => setLandscape(true)}
                  />
                  <span className="text-sm font-medium">In ngang</span>
                </label>
              </div>
            </fieldset>

            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2">
              <input
                type="checkbox"
                className="size-4 accent-blue-600"
                checked={duplex}
                onChange={(e) => setDuplex(e.target.checked)}
                disabled={createMutation.isPending}
              />
              <span className="text-sm">
                <span className="font-medium">In hai mặt</span>
                <span className="block text-xs text-muted-foreground">
                  Máy trạm sẽ in với tùy chọn hai mặt
                </span>
              </span>
            </label>

            {file && fileFormatOf(file) === "pdf" && previewUrl && (
              <div className="overflow-hidden rounded-lg border border-border">
                <iframe
                  title={`Xem trước ${file.name}`}
                  src={previewUrl}
                  className="hidden h-[420px] w-full bg-white md:block"
                />
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="block px-3 py-2 text-sm text-blue-600 underline md:hidden"
                >
                  Mở xem trước PDF
                </a>
              </div>
            )}
            {file && fileFormatOf(file) !== "pdf" && (
              <p className="text-sm text-muted-foreground">
                File Word sẽ được máy trạm mở và in bằng Word hoặc WPS. Trình duyệt không xem trước được file này.
              </p>
            )}

            <Button
              type="button"
              className="w-full sm:w-auto"
              disabled={!file || createMutation.isPending}
              onClick={() => createMutation.mutate()}
            >
              {createMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Printer className="size-4" />
              )}
              {createMutation.isPending ? "Đang gửi..." : "In"}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Lệnh in của tôi</CardTitle>
            <CardDescription>Trạng thái được cập nhật khi máy trạm xử lý file.</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Đang tải...
              </div>
            )}
            {isError && (
              <p className="text-sm text-red-600">
                {error instanceof Error ? error.message : "Không tải được danh sách lệnh in"}
              </p>
            )}
            {!isLoading && !isError && jobs.length === 0 && (
              <p className="text-sm text-muted-foreground">Chưa có lệnh in nào.</p>
            )}
            <ul className="space-y-3">
              {jobs.map((job: PrintJobItem) => (
                <li key={job.id} className="rounded-lg border border-border px-3 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{job.fileName}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatDate(job.createdAt)} · {formatSize(job.fileSize)}
                        {job.landscape ? " · In ngang" : " · In dọc"}
                        {job.duplex ? " · Hai mặt" : " · Một mặt"}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ring-1",
                        STATUS_CLASS[job.status]
                      )}
                    >
                      {STATUS_LABEL[job.status]}
                    </span>
                  </div>
                  {job.status === "printed" && job.result && (
                    <p className="mt-2 text-xs text-muted-foreground">Kết quả máy trạm: {job.result}</p>
                  )}
                  {job.status === "failed" && job.error && (
                    <p className="mt-2 text-xs text-red-600 dark:text-red-400 [overflow-wrap:anywhere]">
                      {job.error}
                    </p>
                  )}
                  {job.status === "queued" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-2"
                      disabled={cancelMutation.isPending}
                      onClick={() => cancelMutation.mutate(job.id)}
                    >
                      Hủy
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
