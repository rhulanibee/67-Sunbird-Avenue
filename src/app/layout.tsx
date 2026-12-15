import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";
import { SessionBootstrap } from "@/components/session-bootstrap";

export const metadata: Metadata = {
  title: {
    default: "Sunbird Property Management",
    template: "%s · Sunbird Property Management",
  },
  description:
    "Tenant and property management for 67 Sunbird Avenue — rent ledgers, statements, maintenance and overdue reminders.",
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#1e3931",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        <SessionBootstrap />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
