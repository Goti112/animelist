"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/Icon";

const LINKS: { href: string; label: string; icon: IconName }[] = [
  { href: "/list", label: "My list", icon: "list" },
  { href: "/season", label: "Season", icon: "season" },
  { href: "/search", label: "Search", icon: "search" },
  { href: "/feed", label: "Activity", icon: "people" },
];

function useIsCurrent() {
  const pathname = usePathname();
  return (href: string) => pathname === href || pathname.startsWith(`${href}/`);
}

export function NavLinks() {
  const isCurrent = useIsCurrent();
  return LINKS.map(({ href, label }) => (
    <Link key={href} href={href} aria-current={isCurrent(href) ? "page" : undefined} className="tab">
      {label}
    </Link>
  ));
}

/** The same links within reach of a thumb. */
export function BottomTabs() {
  const isCurrent = useIsCurrent();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t bg-surface pb-[env(safe-area-inset-bottom)] sm:hidden"
    >
      {LINKS.map(({ href, label, icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={isCurrent(href) ? "page" : undefined}
          className="group flex flex-col items-center gap-0.5 py-1.5 text-xs font-medium text-muted aria-[current=page]:text-ink"
        >
          <span className="max-w-full rounded-full px-4 py-0.5 group-aria-[current=page]:bg-mark group-aria-[current=page]:text-on-mark">
            <Icon name={icon} />
          </span>
          {label}
        </Link>
      ))}
    </nav>
  );
}
