import type { Metadata } from "next";
import { Fraunces, Geist } from "next/font/google";
import "./globals.css";
import { SessionProvider } from "@/components/providers/session";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { RoleChooser } from "@/components/layout/RoleChooser";
import { Toaster } from "@/components/ui/sonner";

const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const display = Fraunces({ variable: "--font-display", subsets: ["latin"], axes: ["opsz"] });

export const metadata: Metadata = {
  title: "PisquOC · Misiones de dron para la gestión del riesgo de desastres",
  description:
    "Vuelos de dron para comunidades en riesgo en Perú. Cada sol es verificable hasta el vuelo que pagó.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-PE" className={`${sans.variable} ${display.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-background font-sans text-foreground">
        <SessionProvider>
          <SiteHeader />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</main>
          <SiteFooter />
          <RoleChooser />
          <Toaster richColors position="top-center" />
        </SessionProvider>
      </body>
    </html>
  );
}
