import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  /* Suas outras opções de configuração aqui */
  
  // Adicione a linha abaixo para desativar a ferramenta de desenvolvimento
  devIndicators: false,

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
    ],
  },
};

export default nextConfig;