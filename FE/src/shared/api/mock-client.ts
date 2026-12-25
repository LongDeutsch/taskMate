// File: src/shared/api/mock-client.ts
import type { User, Task, AutomationRule, TaskStatus, TaskPriority, Project, TodayBirthday } from "@/shared/types";
import {
  getStoredUsers,
  getStoredTasks,
  getStoredRules,
  getStoredProjects,
  setStoredUsers,
  setStoredTasks,
  setStoredRules,
  setStoredProjects,
} from "./mock-data";
import { getStoredAuthUser, setStoredAuthUser } from "@/features/auth/store/auth-store";
import { calcAgeFromDateOfBirth, getProfileAgeError, isBirthdayToday } from "@/shared/lib/birthday";

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PROFILE_STORAGE_KEY = "taskmate_profile";

function getStoredProfile(): Record<string, Partial<User>> {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function setStoredProfile(profiles: Record<string, Partial<User>>) {
  localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profiles));
}

export async function mockLogin(username: string, password: string): Promise<User | null> {
  await delay(400);
  const users = getStoredUsers();
  const user = users.find(
    (u) => !u.disabled && u.username === username && u.password === password
  );
  if (!user) return null;
  const { password: _, ...rest } = user;
  return rest as User;
}

export async function mockChangePassword(currentPassword: string, newPassword: string): Promise<User> {
  await delay(300);
  const authUser = getStoredAuthUser();
  if (!authUser) throw new Error("Chưa đăng nhập");
  const users = getStoredUsers();
  const index = users.findIndex((u) => u.id === authUser.id);
  if (index < 0) throw new Error("Không tìm thấy tài khoản");
  if (users[index].password !== currentPassword) {
    throw new Error("Mật khẩu hiện tại không đúng");
  }
  if (newPassword.length < 8) throw new Error("Mật khẩu mới cần ít nhất 8 ký tự");
  if (newPassword === currentPassword) throw new Error("Mật khẩu mới phải khác mật khẩu hiện tại");
  users[index] = { ...users[index], password: newPassword, mustChangePassword: false };
  setStoredUsers(users);
  const { password: _password, ...rest } = users[index];
  return rest as User;
}

export async function mockResetUserPassword(
  id: string
): Promise<{ user: User; temporaryPassword: string }> {
  await delay(300);
  const authUser = getStoredAuthUser();
  if (!authUser || authUser.role !== "ADMIN") throw new Error("Không có quyền đặt lại mật khẩu");
  if (authUser.id === id) {
    throw new Error("Không thể đặt lại mật khẩu của chính mình tại đây. Hãy dùng trang Hồ sơ cá nhân.");
  }
  const users = getStoredUsers();
  const index = users.findIndex((u) => u.id === id);
  if (index < 0) throw new Error("Không tìm thấy tài khoản");
  const temporaryPassword = "TempPass9";
  users[index] = { ...users[index], password: temporaryPassword, mustChangePassword: true };
  setStoredUsers(users);
  const { password: _password, ...rest } = users[index];
  return { user: rest as User, temporaryPassword };
}

export async function mockGetTodayBirthdays(): Promise<TodayBirthday[]> {
  await delay(150);
  const users = getStoredUsers().filter((u) => !u.disabled);
  const profiles = getStoredProfile();
  return users
    .map((u) => {
      const profile = profiles[u.id] ?? {};
      const dateOfBirth = profile.dateOfBirth ?? u.dateOfBirth ?? null;
      if (!dateOfBirth || !isBirthdayToday(dateOfBirth)) return null;
      return {
        id: u.id,
        fullName: u.fullName,
        dateOfBirth,
        age: calcAgeFromDateOfBirth(dateOfBirth),
      };
    })
    .filter((b): b is TodayBirthday => b != null);
}

export async function mockGetProfile(): Promise<User> {
  await delay(200);
  const user = getStoredAuthUser();
  if (!user) throw new Error("Chưa đăng nhập");
  const profiles = getStoredProfile();
  const profile = profiles[user.id] ?? {};
  return { ...user, ...profile } as User;
}

export async function mockUpdateProfile(
  data: {
    fullName?: string | null;
    dateOfBirth?: string | null;
    gender?: string | null;
    joinDate?: string | null;
    position?: string | null;
    phone?: string | null;
    email?: string | null;
    webmailUrl?: string | null;
    smtpHost?: string | null;
    webmailPassword?: string | null;
    mailTemplate?: User["mailTemplate"];
    timeOffExtraRecipients?: User["timeOffExtraRecipients"];
  },
  _avatarFile?: File
): Promise<User> {
  await delay(300);
  const user = getStoredAuthUser();
  if (!user) throw new Error("Chưa đăng nhập");
  if (data.dateOfBirth) {
    const ageError = getProfileAgeError(data.dateOfBirth);
    if (ageError) throw new Error(ageError);
  }
  const profiles = getStoredProfile();
  const current = profiles[user.id] ?? {};
  const age =
    data.dateOfBirth !== undefined
      ? calcAgeFromDateOfBirth(data.dateOfBirth)
      : current.age ?? user.age ?? null;
  if (data.fullName !== undefined && !String(data.fullName ?? "").trim()) {
    throw new Error("Họ và tên không được để trống");
  }
  const updated = {
    ...user,
    ...current,
    ...data,
    age,
    hasWebmailPassword:
      data.webmailPassword?.trim()
        ? true
        : current.hasWebmailPassword ?? user.hasWebmailPassword ?? false,
  };
  const { webmailPassword: _pw, ...stored } = updated;
  profiles[user.id] = {
    ...(stored.fullName != null ? { fullName: stored.fullName } : {}),
    dateOfBirth: stored.dateOfBirth,
    age: stored.age,
    gender: stored.gender,
    joinDate: stored.joinDate,
    position: stored.position,
    phone: stored.phone,
    email: stored.email,
    webmailUrl: stored.webmailUrl,
    smtpHost: stored.smtpHost,
    hasWebmailPassword: stored.hasWebmailPassword,
  };
  setStoredProfile(profiles);
  setStoredAuthUser(stored as User);
  return stored as User;
}

export async function mockGetTasks(filters?: {
  status?: TaskStatus;
  priority?: TaskPriority;
  search?: string;
  assigneeId?: string;
  projectId?: string;
  sortBy?: "deadline" | "createdAt" | "priority";
}): Promise<Task[]> {
  await delay(300);
  let list = [...getStoredTasks()];
  if (filters?.assigneeId) list = list.filter((t) => t.assigneeId === filters.assigneeId);
  if (filters?.projectId) list = list.filter((t) => t.projectId === filters.projectId);
  if (filters?.status) list = list.filter((t) => t.status === filters.status);
  if (filters?.priority) list = list.filter((t) => t.priority === filters.priority);
  if (filters?.search) {
    const q = filters.search.toLowerCase();
    list = list.filter((t) => t.title.toLowerCase().includes(q));
  }
  if (filters?.sortBy === "priority") {
    const rank: Record<TaskPriority, number> = { High: 3, Medium: 2, Low: 1 };
    list.sort((a, b) => rank[b.priority] - rank[a.priority]);
  } else {
    const key = filters?.sortBy === "createdAt" ? "createdAt" : "deadline";
    list.sort((a, b) => (a[key] < b[key] ? -1 : 1));
  }
  return list;
}

export async function mockGetTaskById(id: string): Promise<Task | null> {
  await delay(200);
  return getStoredTasks().find((t) => t.id === id) ?? null;
}

export async function mockCreateTask(data: {
  projectId: string | null;
  title: string;
  description: string;
  feedback?: string;
  status: TaskStatus;
  priority: TaskPriority;
  deadline: string;
  assigneeId: string | null;
  collaboratorIds?: string[];
}): Promise<Task> {
  await delay(300);
  const tasks = getStoredTasks();
  const now = new Date().toISOString();
  const task: Task = {
    id: `t-${Date.now()}`,
    ...data,
    createdAt: now,
    updatedAt: now,
  };
  setStoredTasks([...tasks, task]);
  return task;
}

export async function mockUpdateTask(id: string, data: Partial<Task>): Promise<Task | null> {
  await delay(300);
  const tasks = getStoredTasks();
  const idx = tasks.findIndex((t) => t.id === id);
  if (idx === -1) return null;
  const updated = { ...tasks[idx], ...data, updatedAt: new Date().toISOString() };
  const next = [...tasks];
  next[idx] = updated;
  setStoredTasks(next);
  return updated;
}

export async function mockDeleteTask(id: string): Promise<boolean> {
  await delay(300);
  const tasks = getStoredTasks().filter((t) => t.id !== id);
  if (tasks.length === getStoredTasks().length) return false;
  setStoredTasks(tasks);
  return true;
}

function mergeUserProfile(user: User): User {
  const profiles = getStoredProfile();
  const profile = profiles[user.id] ?? {};
  const { password: _, ...rest } = user;
  return { ...rest, ...profile } as User;
}

export async function mockGetUsers(): Promise<User[]> {
  await delay(300);
  return getStoredUsers()
    .filter((u) => !u.deletedAt)
    .map(mergeUserProfile);
}

export async function mockGetUserById(id: string): Promise<User> {
  await delay(200);
  const user = getStoredUsers().find((u) => u.id === id && !u.deletedAt);
  if (!user) throw new Error("User not found");
  return mergeUserProfile(user);
}

export async function mockCreateUser(data: {
  username: string;
  fullName: string;
  email?: string | null;
  roleLabel?: "ADMIN" | "STAFF" | "HR" | "BODS";
}): Promise<User> {
  await delay(300);
  const users = getStoredUsers();
  const roleLabel = data.roleLabel ?? "STAFF";
  const role = roleLabel === "ADMIN" ? "ADMIN" : "USER";
  const email = data.email?.trim() || null;
  if (roleLabel === "HR" && !email) {
    throw new Error("Email bắt buộc khi tạo user HR");
  }
  const user: User = {
    id: `u-${Date.now()}`,
    username: data.username,
    fullName: data.fullName,
    email,
    role,
    roleLabel,
    disabled: false,
    password: "123456",
  };
  setStoredUsers([...users, user]);
  const { password: _, ...rest } = user;
  return rest as User;
}

export async function mockToggleUserDisabled(id: string): Promise<User | null> {
  await delay(300);
  const users = getStoredUsers();
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) return null;
  const next = users.map((u, i) =>
    i === idx ? { ...u, disabled: !u.disabled } : u
  );
  setStoredUsers(next);
  const { password: _, ...rest } = next[idx];
  return rest as User;
}

export async function mockGetAutomationRules(): Promise<AutomationRule[]> {
  await delay(300);
  return getStoredRules();
}

export async function mockCreateAutomationRule(data: {
  name: string;
  description: string;
  trigger: string;
}): Promise<AutomationRule> {
  await delay(300);
  const rules = getStoredRules();
  const rule: AutomationRule = {
    id: `r-${Date.now()}`,
    ...data,
    enabled: true,
    createdAt: new Date().toISOString(),
  };
  setStoredRules([...rules, rule]);
  return rule;
}

// --- Projects ---
export async function mockGetProjects(): Promise<Project[]> {
  await delay(200);
  return getStoredProjects();
}

export async function mockCreateProject(data: { name: string; description: string }): Promise<Project> {
  await delay(300);
  const projects = getStoredProjects();
  const now = new Date().toISOString();
  const project: Project = {
    id: `proj-${Date.now()}`,
    ...data,
    createdAt: now,
    updatedAt: now,
  };
  setStoredProjects([...projects, project]);
  return project;
}

export async function mockUpdateProject(id: string, data: Partial<Pick<Project, "name" | "description">>): Promise<Project | null> {
  await delay(300);
  const projects = getStoredProjects();
  const idx = projects.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  const updated = { ...projects[idx], ...data, updatedAt: new Date().toISOString() };
  const next = [...projects];
  next[idx] = updated;
  setStoredProjects(next);
  return updated;
}

export async function mockDeleteProject(id: string): Promise<boolean> {
  await delay(300);
  const projects = getStoredProjects().filter((p) => p.id !== id);
  if (projects.length === getStoredProjects().length) return false;
  setStoredProjects(projects);
  const tasks = getStoredTasks().filter((t) => t.projectId !== id);
  setStoredTasks(tasks);
  return true;
}
