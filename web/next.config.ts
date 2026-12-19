import type { NextConfig } from "next";

// Бүх хуудас клиент талд ажилладаг тул статик файл болгон (out/) Cloudflare Pages-д байршуулна.
// Бизнес логик бүгд Go API-д (NEXT_PUBLIC_API_URL).
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
};

export default nextConfig;
