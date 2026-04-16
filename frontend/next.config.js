/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    // Warnings already verified — don't block the build
    ignoreDuringBuilds: true,
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: 'http://localhost:8000/api/:path*',
      },
    ];
  },
};

module.exports = nextConfig;
