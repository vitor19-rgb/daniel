// src/hooks/use-auth.tsx

'use client';

import { useState, useEffect, createContext, useContext, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { auth, db } from '@/lib/firebase'; // Importamos a nossa configuração central
import { 
  onAuthStateChanged, 
  signOut, 
  User as FirebaseUser 
} from 'firebase/auth';
import { doc, getDoc, setDoc, query, where, collection, getDocs } from 'firebase/firestore';
import type { Doctor, Patient, AdminUser } from '@/lib/types';
import { Loader2 } from 'lucide-react';

// O nosso tipo User agora pode ser um dos três, ou nulo. Adicionamos a propriedade 'role'.
type User = (Patient | Doctor | AdminUser) & { role: 'patient' | 'doctor' | 'admin' };

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isDoctor: boolean;
  isLoading: boolean;
  // As funções de login e registo foram movidas para os seus próprios componentes
  logout: () => void;
  updateUser: (updatedUser: User) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    // onAuthStateChanged é um "ouvinte" que notifica sobre mudanças no estado de login do Firebase
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        // Se o utilizador estiver logado, buscamos os dados dele no Firestore para saber a sua "role"
        
        // Primeiro, procuramos na coleção 'doctors'
        let userDoc = await getDoc(doc(db, 'doctors', firebaseUser.uid));
        if (userDoc.exists()) {
          setUser({ id: userDoc.id, ...userDoc.data(), role: 'doctor' } as User);
          setIsLoading(false);
          return;
        }

        // Se não for médico, procuramos na coleção 'patients'
        userDoc = await getDoc(doc(db, 'patients', firebaseUser.uid));
        if (userDoc.exists()) {
          setUser({ id: userDoc.id, ...userDoc.data(), role: 'patient' } as User);
          setIsLoading(false);
          return;
        }
        
        // Se não for nenhum dos dois, verificamos se é o admin
        if (firebaseUser.email === 'admin@consu.online') {
            setUser({
                id: firebaseUser.uid,
                name: 'Admin',
                email: 'admin@consu.online',
                role: 'admin'
            } as User);
            setIsLoading(false);
            return;
        }

        // Se não encontrarmos o utilizador em nenhuma coleção, deslogamos por segurança
        await signOut(auth);
        setUser(null);

      } else {
        setUser(null);
      }
      setIsLoading(false);
    });

    // Desliga o "ouvinte" quando o componente é desmontado para evitar fugas de memória
    return () => unsubscribe();
  }, []);

  const logout = async () => {
    const wasAdmin = user?.role === 'admin';
    const wasDoctor = user?.role === 'doctor';
    await signOut(auth);
    setUser(null);
    if (wasAdmin) {
        router.push('/admin/login');
    } else if (wasDoctor) {
        router.push('/doctor/login');
    } else {
        router.push('/login');
    }
  };
  
  const updateUser = async (updatedUser: User) => {
    if (updatedUser) {
        let collectionName = '';
        if(updatedUser.role === 'doctor') collectionName = 'doctors';
        if(updatedUser.role === 'patient') collectionName = 'patients';
        
        if(collectionName) {
            await setDoc(doc(db, collectionName, updatedUser.id), updatedUser, { merge: true });
        }
        setUser(updatedUser);
    }
  };

  const contextValue: AuthContextType = {
    user,
    isAuthenticated: !!user,
    isAdmin: user?.role === 'admin',
    isDoctor: user?.role === 'doctor',
    isLoading,
    logout,
    updateUser,
  };

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

// Este componente agora vai funcionar corretamente
export const ProtectRoute = ({ children, adminOnly = false, doctorOnly = false }: { children: ReactNode, adminOnly?: boolean, doctorOnly?: boolean }) => {
  const { isAuthenticated, isAdmin, isDoctor, isLoading, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading) {
      if (!isAuthenticated) {
        if (adminOnly) router.push('/admin/login');
        else if (doctorOnly) router.push('/doctor/login');
        else router.push('/login');
      } else {
        if (adminOnly && !isAdmin) router.push(isDoctor ? '/doctor/dashboard' : '/dashboard');
        if (doctorOnly && !isDoctor) router.push(isAdmin ? '/admin/dashboard' : '/dashboard');
      }
    }
  }, [isAuthenticated, isAdmin, isDoctor, isLoading, router, adminOnly, doctorOnly, user]);

  if (isLoading || !isAuthenticated || (adminOnly && !isAdmin) || (doctorOnly && !isDoctor)) {
    return (
      <div className="flex h-screen w-full items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  return <>{children}</>;
};