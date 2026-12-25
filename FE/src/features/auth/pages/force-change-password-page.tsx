import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { changePassword } from "@/shared/api";
import { getHomePathForUser } from "@/app/config/nav-items";
import { notifyAuthUserUpdated } from "@/features/auth/store/auth-store";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PasswordField } from "@/shared/components/password-field";
import { Loader2 } from "lucide-react";
import { toast } from "@/shared/lib/toast";

export function ForceChangePasswordPage() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [form, setForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => changePassword(form.currentPassword, form.newPassword),
    onSuccess: (updatedUser) => {
      notifyAuthUserUpdated(updatedUser);
      toast.success("Đã đổi mật khẩu.");
      navigate(getHomePathForUser(updatedUser), { replace: true });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Không đổi được mật khẩu";
      setError(msg);
      toast.error(msg);
    },
  });

  useEffect(() => {
    if (user && !user.mustChangePassword) {
      navigate(getHomePathForUser(user), { replace: true });
    }
  }, [user, navigate]);

  if (user && !user.mustChangePassword) {
    return <Navigate to={getHomePathForUser(user)} replace />;
  }

  function handleSubmit() {
    if (!form.currentPassword || !form.newPassword || !form.confirmPassword) {
      setError("Vui lòng nhập đủ mật khẩu tạm, mật khẩu mới và xác nhận");
      return;
    }
    if (form.newPassword.length < 8) {
      setError("Mật khẩu mới cần ít nhất 8 ký tự");
      return;
    }
    if (form.newPassword !== form.confirmPassword) {
      setError("Mật khẩu mới và xác nhận không khớp");
      return;
    }
    if (form.newPassword === form.currentPassword) {
      setError("Mật khẩu mới phải khác mật khẩu tạm");
      return;
    }
    setError(null);
    mutation.mutate();
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8 text-foreground">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Đổi mật khẩu bắt buộc</CardTitle>
          <CardDescription>
            Tài khoản {user?.username ? `@${user.username}` : ""} đang dùng mật khẩu tạm. Hãy đặt mật
            khẩu mới trước khi vào TaskMate.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <PasswordField
            id="temp-password"
            label="Mật khẩu tạm"
            autoComplete="current-password"
            value={form.currentPassword}
            onChange={(value) => setForm((prev) => ({ ...prev, currentPassword: value }))}
          />
          <PasswordField
            id="forced-new-password"
            label="Mật khẩu mới"
            autoComplete="new-password"
            value={form.newPassword}
            onChange={(value) => setForm((prev) => ({ ...prev, newPassword: value }))}
          />
          <PasswordField
            id="forced-confirm-password"
            label="Xác nhận mật khẩu mới"
            autoComplete="new-password"
            value={form.confirmPassword}
            onChange={(value) => setForm((prev) => ({ ...prev, confirmPassword: value }))}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={handleSubmit} disabled={mutation.isPending}>
              {mutation.isPending ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  Đang đổi...
                </>
              ) : (
                "Đổi mật khẩu"
              )}
            </Button>
            <Button type="button" variant="outline" onClick={logout}>
              Đăng xuất
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
