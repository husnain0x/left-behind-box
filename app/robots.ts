import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/rooms", "/facilities", "/reserve", "/about", "/contact", "/lost-and-found", "/privacy", "/terms"],
        disallow: [
          "/guest/",
          "/dashboard",
          "/items",
          "/log",
          "/reports",
          "/ai-history",
          "/stays",
          "/reservations",
          "/manager",
          "/profile",
          "/login",
          "/register",
          "/claim",
          "/report/status",
          "/api/",
        ],
      },
    ],
  };
}
