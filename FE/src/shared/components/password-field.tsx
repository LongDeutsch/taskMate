import { useState } from "react";
import { Copy, Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";

type PasswordFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  className?: string;
};

export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  className,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  async function copyText(text: string) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch {
        // Một số trình duyệt chặn Clipboard API; dùng cách chọn rồi copy.
      }
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(area);
    if (!copied) throw new Error("copy failed");
  }

  async function handleCopy() {
    if (!value) {
      toast.error("Chưa có mật khẩu để sao chép");
      return;
    }
    try {
      await copyText(value);
      toast.success("Đã sao chép mật khẩu");
    } catch {
      toast.error("Không sao chép được. Hãy copy thủ công.");
    }
  }

  return (
    <div className={cn("grid gap-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="pr-16"
        />
        <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
          <button
            type="button"
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:text-foreground"
            onClick={handleCopy}
            aria-label={`Sao chép ${label.toLowerCase()}`}
          >
            <Copy className="size-4" />
          </button>
          <button
            type="button"
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:text-foreground"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
          >
            {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}
