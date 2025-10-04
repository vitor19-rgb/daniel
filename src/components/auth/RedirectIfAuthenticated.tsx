// src/components/auth/RedirectIfAuthenticated.tsx

'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { Loader2 } from 'lucide-react';

export function RedirectIfAuthenticated({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isAdmin, isDoctor, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    // Se não estiver a carregar e o utilizador ESTIVER autenticado...
    if (!isLoading && isAuthenticated) {
      //...redireciona para o painel correto com base na sua função.
      if (isAdmin) {
        router.push('/admin/dashboard');
      } else if (isDoctor) {
        router.push('/doctor/dashboard');
      } else {
        router.push('/dashboard'); // Painel do Paciente
      }
    }
  }, [isAuthenticated, isAdmin, isDoctor, isLoading, router]);

  // Enquanto verifica o estado de autenticação ou se estiver a redirecionar, mostra um loading.
  if (isLoading || isAuthenticated) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  // Se não estiver autenticado, mostra o conteúdo da página (o formulário de login/registo).
  return <>{children}</>;
}