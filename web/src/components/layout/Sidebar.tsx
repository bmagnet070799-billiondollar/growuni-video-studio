"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Newspaper,
  PlusCircle,
  GraduationCap,
  Clapperboard,
  FileText,
  Eye,
  Download,
  UserCircle,
  FileCode2,
  BarChart3,
  Settings,
  LogOut,
  Video,
} from "lucide-react";

// ─── Nav config ───────────────────────────────────────────────────────────────

interface NavItem {
  href: string;
  label: string;
  icon: React.ElementType;
  badge?: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    ],
  },
  {
    label: "Content",
    items: [
      { href: "/news", label: "News Feed", icon: Newspaper },
      { href: "/news/new", label: "Add News", icon: PlusCircle },
      { href: "/exam", label: "Exam Videos", icon: GraduationCap },
      { href: "/exam/new", label: "New Exam", icon: PlusCircle },
    ],
  },
  {
    label: "Pipeline",
    items: [
      { href: "/production", label: "Production Queue", icon: Clapperboard },
      { href: "/scripts", label: "Script Review", icon: FileText },
      { href: "/qc", label: "QC Review", icon: Eye },
      { href: "/downloads", label: "Downloads", icon: Download },
    ],
  },
  {
    label: "Studio",
    items: [
      { href: "/avatars", label: "Avatars", icon: UserCircle },
      { href: "/templates", label: "Templates", icon: FileCode2 },
      { href: "/analytics", label: "Analytics", icon: BarChart3 },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function Sidebar() {
  const pathname = usePathname();

  function isActive(href: string): boolean {
    if (href === "/dashboard") return pathname === "/dashboard";
    return pathname === href || pathname.startsWith(href + "/");
  }

  async function handleSignOut() {
    try {
      await signOut(auth);
    } catch {
      // auth state listener in layout will redirect
    }
  }

  return (
    <aside className="flex h-screen w-60 flex-shrink-0 flex-col border-r border-surface-border bg-surface">
      {/* Logo */}
      <div className="flex h-14 items-center gap-2.5 border-b border-surface-border px-4">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent">
          <Video className="h-4 w-4 text-accent-foreground" />
        </div>
        <div className="leading-tight">
          <p className="text-sm font-bold text-foreground">GrowUni</p>
          <p className="text-[10px] text-muted">Video Studio</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2 py-3">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="mb-4">
            <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-widest text-muted">
              {group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = isActive(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
                        active
                          ? "bg-accent/10 text-accent font-medium"
                          : "text-muted hover:bg-surface-elevated hover:text-foreground"
                      )}
                    >
                      <item.icon
                        className={cn(
                          "h-4 w-4 flex-shrink-0",
                          active ? "text-accent" : "text-muted"
                        )}
                      />
                      {item.label}
                      {item.badge && (
                        <span className="ml-auto flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent/20 px-1 text-[10px] font-semibold text-accent">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Sign out */}
      <div className="border-t border-surface-border p-2">
        <button
          onClick={handleSignOut}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2",
            "text-sm text-muted transition-colors",
            "hover:bg-surface-elevated hover:text-foreground"
          )}
        >
          <LogOut className="h-4 w-4 flex-shrink-0" />
          Sign out
        </button>
      </div>
    </aside>
  );
}
