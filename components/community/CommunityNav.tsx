"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/components/LanguageProvider";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { dictionary } from "@/lib/community/i18n";
export default function CommunityNav({ admin }: { admin: boolean }) {
  const { locale } = useLanguage(),
    c = dictionary(locale),
    pathname = usePathname();
  const links = [
    { href: "/projects", label: c.projects },
    { href: "/sessions", label: c.sessions },
    { href: "/makers", label: c.makers },
    ...(admin ? [{ href: "/admin", label: c.admin }] : []),
  ];
  return (
    <nav aria-label={c.community} className="community-nav">
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={pathname === l.href || pathname.startsWith(l.href + "/") ? "page" : undefined}
        >
          {l.label}
        </Link>
      ))}
      <LanguageSwitcher className="border-0 min-[851px]:border-l-4 ml-auto" />
    </nav>
  );
}
