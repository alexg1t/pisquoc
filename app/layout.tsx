import type { Metadata } from "next";
import { Fraunces, Geist } from "next/font/google";
import "./globals.css";
import { SessionProvider } from "@/components/providers/session";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { RoleChooser } from "@/components/layout/RoleChooser";
import { Toaster } from "@/components/ui/sonner";
import { I18nProvider } from "@/lib/i18n";
import { translate } from "@/lib/i18n/core";
import { serverLang } from "@/lib/i18n/server";

const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const display = Fraunces({ variable: "--font-display", subsets: ["latin"], axes: ["opsz"] });

export async function generateMetadata(): Promise<Metadata> {
  const lang = await serverLang();
  return {
    // URLs absolutas de la vista previa al compartir (opengraph-image, twitter-image).
    metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://pisquoc.vercel.app"),
    title: translate(lang, "PisquOC · Misiones de dron para la gestión del riesgo de desastres"),
    description: translate(lang, "Vuelos de dron para comunidades en riesgo en Perú. Cada sol es verificable hasta el vuelo que pagó."),
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await serverLang();
  return (
    <html lang={lang === "en" ? "en" : "es-PE"} className={`${sans.variable} ${display.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-background font-sans text-foreground">
        <I18nProvider initial={lang}>
        <SessionProvider>
          <SiteHeader />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</main>
          <SiteFooter />
          <RoleChooser />
          <Toaster richColors position="top-center" />
        </SessionProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
