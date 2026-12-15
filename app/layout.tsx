import type { Metadata } from "next";
import { cookies } from "next/headers";
import localFont from "next/font/local";
import LanguageProvider from "@/components/LanguageProvider";
import { LANGUAGE_COOKIE, resolveLocale } from "@/lib/i18n";
import SiteHeader from "@/components/SiteHeader";
import Footer from "@/components/Footer";
import "./globals.css"; // Global styles

const plusJakartaSans = localFont({
  src: "../public/fonts/PlusJakartaSans.ttf",
  display: "swap",
  variable: "--font-sans",
});

export const metadata: Metadata = { metadataBase: new URL("https://espaicrea.cat") };

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const initialLocale = resolveLocale(cookieStore.get(LANGUAGE_COOKIE)?.value);

  return (
    <html lang={initialLocale} className={plusJakartaSans.variable}>
      <body suppressHydrationWarning>
        <LanguageProvider initialLocale={initialLocale}>
          <div className="community-shell">
            <SiteHeader />
            {children}
            <Footer />
          </div>
        </LanguageProvider>
      </body>
    </html>
  );
}
