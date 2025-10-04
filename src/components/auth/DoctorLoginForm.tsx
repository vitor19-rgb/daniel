// src/components/auth/DoctorLoginForm.tsx

'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { useState } from 'react';
import { Loader2 } from 'lucide-react';

// --- NOVAS IMPORTAÇÕES DO FIREBASE ---
import { signInWithEmailAndPassword } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';

const formSchema = z.object({
  email: z.string().email({ message: 'Endereço de e-mail inválido.' }),
  password: z.string().min(1, { message: 'A senha é obrigatória.' }),
});

export function DoctorLoginForm() {
  const router = useRouter();
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  // --- FUNÇÃO onSubmit ATUALIZADA PARA O FIREBASE ---
  async function onSubmit(values: z.infer<typeof formSchema>) {
    setIsLoading(true);
    try {
      // 1. Tenta autenticar o utilizador com o Firebase Authentication
      const userCredential = await signInWithEmailAndPassword(auth, values.email, values.password);
      
      // 2. Após o sucesso, verifica se este utilizador é realmente um médico no Firestore
      const userDocRef = doc(db, "doctors", userCredential.user.uid);
      const userDoc = await getDoc(userDocRef);

      if (!userDoc.exists()) {
        // Se o perfil não existe na coleção 'doctors', não é um médico.
        // Forçamos o logout para não deixar uma sessão inválida ativa.
        await auth.signOut();
        throw new Error("auth/user-not-doctor");
      }

      // 3. Se tudo estiver correto, redireciona para o painel do médico
      toast({
        title: 'Login bem-sucedido',
        description: 'Bem-vindo(a), Doutor(a)!',
      });
      router.push('/doctor/dashboard');

    } catch (error: any) {
      console.error("Falha no login do médico:", error);
      let description = 'Credenciais de médico inválidas. Verifique o email e a senha.';
      
      if (error.message === "auth/user-not-doctor") {
        description = "Este utilizador não tem permissões de médico.";
      } else if (error.code === 'auth/invalid-credential') {
        description = "Credenciais inválidas. Verifique o email e a senha.";
      }

      toast({
        variant: 'destructive',
        title: 'Falha no Login',
        description,
      });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Email</FormLabel>
              <FormControl>
                <Input placeholder="medico@consu.online" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Senha</FormLabel>
              <FormControl>
                <Input type="password" placeholder="••••••••" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" className="w-full" disabled={isLoading}>
          {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Login
        </Button>
      </form>
    </Form>
  );
}