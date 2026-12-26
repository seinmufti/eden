import type { Metadata } from "next";

export const SITE = "https://stroll.chat";

const PICTURE = { url: "/share.png", width: 1702, height: 958, alt: "Stroll. Bump into someone new." };

/** What search results and shared links show for a page. */
export const pageMetadata = (path: string, title: string, description: string): Metadata => ({
  title: { absolute: title },
  description,
  alternates: { canonical: path },
  openGraph: { type: "website", siteName: "Stroll", url: path, title, description, images: PICTURE },
  twitter: { card: "summary_large_image", title, description, images: PICTURE },
});

/** For pages only people inside can use. */
export const HIDDEN: Metadata = { robots: { index: false } };

/** Facts for search engines, as the contents of a script tag. */
export const jsonLd = (data: object) => ({
  __html: JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c"),
});
