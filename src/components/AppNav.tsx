"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

const LINKS = [
  { href: "/", label: "Today" },
  { href: "/history", label: "History" },
  { href: "/settings", label: "Settings" },
];

function NavBar({ path }: { path: string | null }) {
  return (
    <nav className="grid grid-cols-3 rounded-lg bg-surface-2 p-1 text-sm" aria-label="Main">
      {LINKS.map((l) => {
        const active = path !== null && (l.href === "/" ? path === "/" : path.startsWith(l.href));
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-md py-1.5 text-center font-medium transition-colors ${
              active ? "bg-surface text-ink shadow-sm" : "text-muted"
            }`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}

function ActiveNav() {
  return <NavBar path={usePathname()} />;
}

/** The current URL is request data, so the active tab streams in; the bar itself is in the static shell. */
export function AppNav() {
  return (
    <Suspense fallback={<NavBar path={null} />}>
      <ActiveNav />
    </Suspense>
  );
}

/** Page frame shared by Today, History and Settings. */
export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <main
      className="mx-auto w-full max-w-lg space-y-5 px-4 pb-32"
      style={{ paddingTop: "calc(env(safe-area-inset-top) + 12px)" }}
    >
      <AppNav />
      {children}
    </main>
  );
}
