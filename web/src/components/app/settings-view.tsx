"use client";

import { Activity, LogOut, Menu as MenuIcon, Monitor, Shield, Sparkles, User as UserIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/app/auth-provider";
import { Avatar } from "@/components/app/avatar";
import { Sidebar } from "@/components/app/sidebar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { auth, errorMessage, fieldError, health } from "@/lib/api";
import { deviceLabel, formatNumber, formatWhen, initialsOf } from "@/lib/format";
import { useAiStatus, useAiUsage, useWorkspaceStats } from "@/lib/queries";
import { useUi } from "@/lib/store";

function Section({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: typeof UserIcon;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <Icon className="size-4 text-brand" />
        {title}
      </h2>
      {description && <p className="mt-1 text-[13px] leading-5 text-ink-muted">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function SettingsView() {
  const { user, setUser, signOut } = useAuth();
  const toast = useToast();
  const { setSidebarOpen } = useUi();

  const [name, setName] = useState(user.name);
  const [savingName, setSavingName] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<Record<string, string | undefined>>({});
  const [savingPassword, setSavingPassword] = useState(false);
  const [confirmSignOutAll, setConfirmSignOutAll] = useState(false);

  const stats = useWorkspaceStats();
  const aiStatus = useAiStatus();
  const usage = useAiUsage();
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: auth.sessions });
  const serverHealth = useQuery({ queryKey: ["health"], queryFn: health, staleTime: 60_000 });

  async function saveName(e: FormEvent) {
    e.preventDefault();
    setSavingName(true);
    try {
      const updated = await auth.updateProfile({ name: name.trim() });
      setUser(updated);
      setName(updated.name);
      toast.success("Profile updated");
    } catch (err) {
      toast.error("Could not save your profile", errorMessage(err));
    } finally {
      setSavingName(false);
    }
  }

  async function savePassword(e: FormEvent) {
    e.preventDefault();
    setPasswordError({});
    if (newPassword !== confirmPassword) {
      setPasswordError({ confirm: "Passwords do not match" });
      return;
    }
    setSavingPassword(true);
    try {
      const res = await auth.changePassword({
        currentPassword: user.hasPassword ? currentPassword : undefined,
        newPassword,
      });
      setUser(res.user);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      void sessions.refetch();
      toast.success("Password updated", "Every other device has been signed out.");
    } catch (err) {
      setPasswordError({
        current: fieldError(err, "currentPassword"),
        next: fieldError(err, "newPassword"),
      });
      if (!fieldError(err, "currentPassword") && !fieldError(err, "newPassword")) {
        toast.error("Could not change your password", errorMessage(err));
      }
    } finally {
      setSavingPassword(false);
    }
  }

  async function revoke(id: string) {
    try {
      await auth.revokeSession(id);
      void sessions.refetch();
      toast.success("Device signed out");
    } catch (err) {
      toast.error("Could not sign that device out", errorMessage(err));
    }
  }

  const features = serverHealth.data?.features;

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="min-w-0 flex-1 px-5 py-6 sm:px-8 lg:px-10 lg:py-8">
        <div className="flex items-center gap-3">
          <button
            aria-label="Open navigation"
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-2 lg:hidden"
          >
            <MenuIcon className="size-5" />
          </button>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Settings</h1>
            <p className="mt-1 text-sm text-ink-muted">Your account, security and workspace.</p>
          </div>
        </div>

        <div className="mt-8 grid max-w-250 gap-5 lg:grid-cols-2">
          <Section icon={UserIcon} title="Profile">
            <div className="flex items-center gap-3">
              <Avatar initials={initialsOf(user.name)} src={user.avatarUrl} size="lg" />
              <div className="min-w-0">
                <p className="truncate font-medium">{user.name}</p>
                <p className="truncate text-[13px] text-ink-muted">{user.email}</p>
                <p className="mt-0.5 text-xs text-ink-muted">Member since {formatWhen(user.createdAt)}</p>
              </div>
            </div>
            <form onSubmit={saveName} className="mt-5 flex flex-col gap-3">
              <Input
                label="Display name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                required
              />
              <Input label="Email" value={user.email} disabled hint="Email addresses cannot be changed yet." />
              <div className="flex justify-end">
                <Button type="submit" loading={savingName} disabled={name.trim() === user.name || !name.trim()}>
                  Save changes
                </Button>
              </div>
            </form>
          </Section>

          <Section
            icon={Shield}
            title={user.hasPassword ? "Change password" : "Set a password"}
            description={
              user.hasPassword
                ? "Changing your password signs out every other device."
                : "This account signs in with Google. Set a password to sign in with email as well."
            }
          >
            <form onSubmit={savePassword} className="flex flex-col gap-3">
              {user.hasPassword && (
                <Input
                  label="Current password"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  error={passwordError.current}
                  required
                />
              )}
              <Input
                label="New password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                error={passwordError.next}
                hint="At least 8 characters."
                required
              />
              <Input
                label="Confirm new password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                error={passwordError.confirm}
                required
              />
              <div className="flex justify-end">
                <Button type="submit" loading={savingPassword} disabled={!newPassword || !confirmPassword}>
                  {user.hasPassword ? "Change password" : "Set password"}
                </Button>
              </div>
            </form>
          </Section>

          <Section icon={Monitor} title="Signed-in devices" description="Revoke any session you do not recognise.">
            {sessions.isLoading ? (
              <p className="text-[13px] text-ink-muted">Loading…</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {sessions.data?.map((session) => (
                  <li
                    key={session.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5"
                  >
                    <span className="min-w-0 text-[13px]">
                      <span className="flex items-center gap-2 font-medium">
                        {deviceLabel(session.userAgent)}
                        {session.current && <Badge tone="success">This device</Badge>}
                      </span>
                      <span className="block font-mono text-xs text-ink-muted">
                        {session.ip ?? "unknown IP"} · since {formatWhen(session.createdAt)}
                      </span>
                    </span>
                    {!session.current && (
                      <Button variant="ghost" size="sm" onClick={() => void revoke(session.id)}>
                        Sign out
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-line pt-4">
              <Button variant="outline" onClick={() => void signOut()}>
                <LogOut className="size-4" />
                Sign out
              </Button>
              <Button variant="danger" onClick={() => setConfirmSignOutAll(true)}>
                Sign out everywhere
              </Button>
            </div>
          </Section>

          <Section icon={Activity} title="Workspace" description="What this account is using.">
            <dl className="grid grid-cols-2 gap-3 text-[13px]">
              {[
                ["Documents", stats.data ? formatNumber(stats.data.stats.total) : "—"],
                ["Favorites", stats.data ? formatNumber(stats.data.stats.starred) : "—"],
                ["Archived", stats.data ? formatNumber(stats.data.stats.archived) : "—"],
                ["In trash", stats.data ? formatNumber(stats.data.stats.trashed) : "—"],
                ["Words stored", stats.data ? formatNumber(stats.data.stats.words) : "—"],
                [
                  "AI requests today",
                  usage.data ? `${usage.data.today.requests} / ${usage.data.today.limit}` : "—",
                ],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-line px-3 py-2.5">
                  <dt className="text-ink-muted">{label}</dt>
                  <dd className="mt-0.5 font-mono text-base font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
          </Section>

          <Section
            icon={Sparkles}
            title="Server features"
            description="Which integrations this deployment has configured."
            >
            <ul className="flex flex-col gap-2 text-[13px]">
              {[
                ["AI (Gemini)", aiStatus.data?.enabled, aiStatus.data?.chatModel ?? "set GEMINI_API_KEY"],
                ["Google sign-in", features?.google, features?.google ? "enabled" : "set GOOGLE_CLIENT_ID / SECRET"],
                ["Email delivery", features?.email, features?.email ? "Resend" : "reset links are logged on the server"],
                ["File storage", true, features?.storage === "s3" ? "S3 / R2 bucket" : "MongoDB GridFS"],
                [
                  "Vector search",
                  true,
                  features?.vectorSearch === "atlas" ? "Atlas Vector Search" : "in-process similarity",
                ],
                ["Database", serverHealth.data?.ok, serverHealth.data?.db ?? "unknown"],
              ].map(([label, ok, detail]) => (
                <li key={String(label)} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
                  <span className="font-medium">{label}</span>
                  <span className="flex items-center gap-2">
                    <span className="font-mono text-xs text-ink-muted">{detail}</span>
                    <Badge tone={ok ? "success" : "neutral"}>{ok ? "on" : "off"}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </main>

      <ConfirmDialog
        open={confirmSignOutAll}
        onClose={() => setConfirmSignOutAll(false)}
        onConfirm={() => void signOut({ everywhere: true })}
        title="Sign out everywhere?"
        description="Every device, including this one, will have to sign in again."
        confirmLabel="Sign out everywhere"
      />
    </div>
  );
}
