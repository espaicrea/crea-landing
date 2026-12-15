import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getMessages, LANGUAGE_COOKIE, resolveLocale } from "@/lib/i18n";
import LandingPage from '@/components/LandingPage';
import Showcase from '@/components/community/Showcase';

export async function generateMetadata(): Promise<Metadata> {
  const cookieStore = await cookies();
  const locale = resolveLocale(cookieStore.get(LANGUAGE_COOKIE)?.value);
  const copy = getMessages(locale);

  return {
    title: copy.metadata.title,
    description: copy.metadata.description,
    alternates: {
      canonical: "/",
    },
    openGraph: {
      title: copy.metadata.title,
      description: copy.metadata.description,
      url: "/",
      type: "website",
      siteName: "[crea]",
    },
  };
}

export default function Home() {
  return <LandingPage showcase={<Showcase />} />;
}
