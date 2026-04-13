/** @type {import('next').NextConfig} */
const config = {
  output: "export",
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  // Disable server-based features incompatible with static export
  experimental: {},
};

export default config;
