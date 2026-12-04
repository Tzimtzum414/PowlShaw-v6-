import type { Metadata } from "next";
import type { ReactNode } from "react";
import { THEME_INIT_SCRIPT } from "@powlshaw/contracts";
import { SITE_COPY } from "@/config/site-copy";
import { PRELOAD_FONT_URLS } from "@/lib/ui/fonts-preload.generated";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: {
    default: SITE_COPY.chrome.siteTitle,
    template: `%s · ${SITE_COPY.prologue.brandTitle} ${SITE_COPY.prologue.brandLatin}`,
  },
  description: SITE_COPY.chrome.siteDescription,
  robots: { index: false, follow: false },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "48x48" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        {PRELOAD_FONT_URLS.map((href) => (
          <link
            key={href}
            rel="preload"
            href={href}
            as="font"
            type="font/woff2"
            crossOrigin="anonymous"
          />
        ))}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
