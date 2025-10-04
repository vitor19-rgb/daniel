// src/app/register/page.tsx

import { PatientRegisterForm } from '@/components/auth/PatientRegisterForm';
import { Logo } from '@/components/Logo';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { AuthProvider } from '@/hooks/use-auth';
import Link from 'next/link';
import { RedirectIfAuthenticated } from '@/components/auth/RedirectIfAuthenticated';

export default function PatientRegisterPage() {
  return (
    <AuthProvider>
      <RedirectIfAuthenticated>
        <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12">
          <div className="mx-auto w-full max-w-sm">
            <Card>
              <CardHeader className="text-center">
                <div className="mb-4 flex justify-center">
                   <Logo />
                </div>
                <CardTitle className="text-2xl font-bold font-headline">Criar uma Conta</CardTitle>
                <CardDescription>Insira seus dados abaixo para se registrar</CardDescription>
              </CardHeader>
              <CardContent>
                <PatientRegisterForm />
                <div className="mt-4 text-center text-sm">
                  Já tem uma conta?{' '}
                  <Link href="/login" className="underline text-primary">
                    Login
                  </Link>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </RedirectIfAuthenticated>
    </AuthProvider>
  );
}