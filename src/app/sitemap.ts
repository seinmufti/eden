import type { MetadataRoute } from "next";
import { GUIDES } from "@/lib/guides";
import { SITE } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITE }, ...Object.values(GUIDES).map(({ path }) => ({ url: SITE + path }))];
}
