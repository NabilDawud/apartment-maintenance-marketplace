import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const isDev = process.env.NODE_ENV === "development";

// Everything the pages use comes from the site itself. Next.js writes small inline scripts into its pages,
// which is why 'unsafe-inline' is needed without making every page dynamic.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  `connect-src 'self'${isDev ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Three photos of a report, see src/domain/photos.ts. Vercel accepts at most 4.5 MB in one request.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  async rewrites() {
    // An unknown file outside a language, such as "/x.txt", gets our own "not found" page too. Files that exist come first.
    // All other addresses get a language in src/proxy.ts.
    return { afterFiles: [{ source: "/:file((?!(?:ar|en|api|_next|_vercel)/).*\\..*)", destination: "/ar/not-found" }] };
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
