import type { Metadata, Viewport } from "next";
import { Overpass } from "next/font/google";
import { UpdateScreen } from "@/components/UpdateScreen";
import { SITE } from "@/lib/site";
import "./globals.css";

// Drawn from American road signs.
const overpass = Overpass({ variable: "--font-overpass", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "Stroll",
  description: "Bump into someone new. Rooms and random one-to-one chats.",
};

export const viewport: Viewport = {
  themeColor: "#eeedf2",
  // Makes room for the on-screen keyboard, so the message box stays in view.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${overpass.variable} antialiased`}>
      <body className="flex min-h-svh flex-col font-sans">
        {children}
        <UpdateScreen />
      </body>
    </html>
  );
}
