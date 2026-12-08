import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
  serverExternalPackages: ["sharp"],
  eslint: { ignoreDuringBuilds: true },
  devIndicators:false,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "littleskin.cn" },
      { protocol: "https", hostname: "trae-api-cn.mchost.guru" },
      { protocol: "https", hostname: "lf-cdn.trae.com.cn" },
    ],
  },

  // 根路径静态重定向，避免客户端 JS 参与
  async redirects() {
    return [
      { source: "/", destination: "/hfutmc", permanent: true },
      { source: "/HFUT-MC", destination: "/hfutmc", permanent: true },
    ];
  },

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "0" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              // unsafe-inline 为必须：React 组件 style={{}} 产生 style 属性，Next.js hydration 需要内联脚本
              `script-src 'self' https://static.cloudflareinsights.com 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
              `style-src 'self' 'unsafe-inline'`,
              "img-src 'self' https://littleskin.cn https://minotar.net https://mc-heads.net https://trae-api-cn.mchost.guru https://lf-cdn.trae.com.cn https://static.hfutmc.cn data:",
              `connect-src 'self' https://cloudflareinsights.com https://*.r2.cloudflarestorage.com https://static.hfutmc.cn${isDev ? " ws: http://127.0.0.1:*" : ""}`,
            ].join("; "),
          },
        ],
      },
      {
        source: "/fonts/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/imgs/合影轮播图/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=604800" }],
      },
      {
        source: "/generated/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=604800" }],
      },
    ];
  },
};

export default nextConfig;
