import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", disallow: ["/api/", "/list", "/feed", "/import", "/settings"] },
    sitemap: `${process.env.BETTER_AUTH_URL ?? ""}/sitemap.xml`,
  };
}
