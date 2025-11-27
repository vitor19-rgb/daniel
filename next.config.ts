import type {NextConfig} from 'next';

const nextConfig: NextConfig = {
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'placehold.co',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'www.conexasaude.com.br',
        port: '',
        pathname: '/**',
      },
      // 👇 Este é o domínio da sua nova imagem
      {
        protocol: 'https',
        hostname: 'www.estacaounimed.com.br',
        port: '',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;
