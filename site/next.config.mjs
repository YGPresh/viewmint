/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The test trading page lives at /test (its tab's own
  // route); /test-trading is the address people type and
  // share, and it answered 404 until Dec 7, 2026. It now
  // redirects to the true route.
  async redirects() {
    return [
      { source: "/test-trading", destination: "/test", permanent: true },
    ];
  },
  webpack: (config) => {
    // The pm-AMM SDK pulls in @anchor-lang/core, whose browser build
    // references Node builtins that webpack must stub out for the
    // client bundle.
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      path: false,
      os: false,
      crypto: false,
    };
    return config;
  },
};

export default nextConfig;
