import { NavLink } from "react-router-dom";
import { CalendarOff, LayoutDashboard, ListTodo, Menu, UserCircle, Users } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { getRoleLabel } from "@/shared/types";

type MobileBottomNavProps = {
  onOpenMenu?: () => void;
};

export function MobileBottomNav({ onOpenMenu }: MobileBottomNavProps) {
  const { isAdmin, user } = useAuth();
  const roleLabel = user ? getRoleLabel(user) : "STAFF";

  const tasksTo = isAdmin ? "/admin/tasks" : "/tasks";
  const tasksLabel = isAdmin ? "Công việc" : "Việc của tôi";
  const items =
    roleLabel === "HR"
      ? [
          { to: "/time-off", label: "Nghỉ phép", icon: CalendarOff },
          { to: "/users", label: "Thành viên", icon: Users },
          { to: "/profile", label: "Hồ sơ", icon: UserCircle },
        ]
      : [
          { to: "/dashboard", label: "Tổng quan", icon: LayoutDashboard },
          { to: tasksTo, label: tasksLabel, icon: ListTodo },
          { to: "/time-off", label: "Nghỉ phép", icon: CalendarOff },
          { to: "/profile", label: "Hồ sơ", icon: UserCircle },
        ];

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md transition-colors dark:border-slate-800 dark:bg-slate-900/95 md:hidden"
      aria-label="Điều hướng chính"
    >
      <ul className="flex items-stretch justify-around">
        {items.map(({ to, label, icon: Icon }) => (
          <li key={to} className="flex-1">
            <NavLink
              to={to}
              className={({ isActive }) =>
                cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 px-2 text-[11px] font-medium transition-colors",
                  isActive
                    ? "font-semibold text-blue-600 dark:text-blue-400"
                    : "text-muted-foreground hover:text-foreground"
                )
              }
            >
              <Icon className="size-5 shrink-0" />
              <span className="truncate">{label}</span>
            </NavLink>
          </li>
        ))}
        <li className="flex-1">
          <button
            type="button"
            onClick={onOpenMenu}
            className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            aria-label="Mở menu đầy đủ"
          >
            <Menu className="size-5 shrink-0" />
            <span className="truncate">Menu</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}
