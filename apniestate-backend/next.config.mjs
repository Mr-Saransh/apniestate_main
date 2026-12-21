/** @type {import('next').NextConfig} */
// trigger reload
const nextConfig = {
  outputFileTracingIncludes: { "/api/**": ["./scripts/supabase-ca.crt"] },
  compiler: { removeConsole: process.env.NODE_ENV === "production" },
  // This is API-only — no frontend pages needed
};

export default nextConfig;
