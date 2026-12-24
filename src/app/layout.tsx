import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import "./globals.css";

const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });
const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Stroll",
  description: "Take a stroll and meet someone new. Rooms and random one-to-one chats.",
};

export const viewport: Viewport = {
  themeColor: "#0f2419",
  // Makes room for the on-screen keyboard, so the message box stays in view.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${figtree.variable} ${bricolage.variable} antialiased`}>
      <body className="flex min-h-svh flex-col font-sans">{children}</body>
    </html>
  );
}
