import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, resolveLocale } from "@/lib/i18n";
import { dictionary } from "./i18n";
export async function communityCopy() {
  return dictionary(
    resolveLocale((await cookies()).get(LANGUAGE_COOKIE)?.value),
  );
}
export async function currentLocale() {
  return resolveLocale((await cookies()).get(LANGUAGE_COOKIE)?.value);
}

export async function communityMetadata(
  route: "projects" | "sessions" | "makers" | "login" | "dashboard" | "admin",
  id?: string,
) {
  const c = await communityCopy();
  const title = `${c[route]} | [crea]`;
  const url = id ? `/${route}/${encodeURIComponent(id)}` : `/${route}`;
  if (["login", "dashboard", "admin"].includes(route)) {
    return { title, robots: { index: false, follow: false } };
  }
  return {
    title,
    description: c.introBody,
    alternates: { canonical: url },
    openGraph: { title, description: c.introBody, url },
  };
}
