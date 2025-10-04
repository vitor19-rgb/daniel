// src/app/dashboard/page.tsx

'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/use-auth';
import type { Appointment, Doctor } from '@/lib/types';
import UpcomingAppointments from '@/components/dashboard/UpcomingAppointments';
import AppointmentScheduler from '@/components/dashboard/AppointmentScheduler';
import PatientSchedule from '@/components/dashboard/PatientSchedule';
import { Skeleton } from '@/components/ui/skeleton';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, addDoc, doc, updateDoc, Timestamp } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';

export default function DashboardPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  
  // --- ESTADOS DO COMPONENTE ---
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [generalPractitioner, setGeneralPractitioner] = useState<Doctor | null>(null);
  const [patientSchedule, setPatientSchedule] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // --- EFEITO PARA CARREGAR DADOS DO FIREBASE ---
  useEffect(() => {
    if (!user || !user.id) {
        console.log("🚫 Usuário não autenticado");
        setIsLoading(false);
        return;
    };

    console.log("👤 Usuário logado:", user.id, user.name);

    // --- CARREGAMENTO DOS MÉDICOS ---
    const doctorsQuery = query(collection(db, "doctors"));
    const unsubscribeDoctors = onSnapshot(doctorsQuery, (snapshot) => {
      const doctorsData = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Doctor);
      console.log("🩺 Médicos carregados:", doctorsData.length);
      setDoctors(doctorsData);

      // Encontra o médico de clínica geral
      const gp = doctorsData.find(doc => doc.id === 'XpSZiqbBh8hDFjin6Yg5RW0Ydk83');
      if (gp) {
        console.log("✅ Médico de clínica geral encontrado:", gp.name);
        setGeneralPractitioner(gp);
      } else {
        console.log("❌ Médico de clínica geral NÃO encontrado!");
      }
      
      setIsLoading(false);
    }, (error) => {
        console.error("❌ Erro ao buscar médicos:", error);
        toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar os dados dos médicos.' });
        setIsLoading(false);
    });

    // --- CARREGAMENTO DAS CONSULTAS DO PACIENTE ---
    const appointmentsQuery = query(collection(db, "appointments"), where("patientId", "==", user.id));
    const unsubscribeAppointments = onSnapshot(appointmentsQuery, (snapshot) => {
      console.log("🔄 Atualização recebida do Firebase. Documentos:", snapshot.docs.length);
      
      const appointmentsData = snapshot.docs.map(doc => { 
        const data = doc.data();
        
        // Converte Timestamp para string ISO
        let finalDateTime: string;
        if (data.dateTime && typeof data.dateTime.toDate === 'function') {
          finalDateTime = (data.dateTime as Timestamp).toDate().toISOString();
        } else {
          finalDateTime = new Date(data.dateTime).toISOString();
        }

        const appointment = { 
          ...data, 
          id: doc.id,
          dateTime: finalDateTime
        } as Appointment;

        console.log("📋 Consulta:", {
          id: appointment.id,
          patientId: appointment.patientId,
          patientName: appointment.patientName, 
          doctorName: appointment.doctorName,
          dateTime: appointment.dateTime,
          status: appointment.status,
          isNew: appointment.isNew
        });
        
        return appointment;
      });
      
      console.log("🎯 TOTAL de consultas do paciente:", appointmentsData.length);
      console.log("📊 Status das consultas:", appointmentsData.map(a => ({ 
        doctor: a.doctorName, 
        status: a.status, 
        isNew: a.isNew,
        date: a.dateTime 
      })));
      
      setAppointments(appointmentsData);
      
      // Remove a flag isNew automaticamente quando uma nova consulta é detectada
      const newApp = appointmentsData.find(app => app.isNew === true);
      if (newApp && user) {
        console.log("🆕 Nova consulta detectada, removendo flag isNew...");
        updateDoc(doc(db, "appointments", newApp.id), {
          isNew: false
        }).then(() => {
          console.log("✅ Flag isNew removida automaticamente");
        }).catch(error => {
          console.error("❌ Erro ao remover flag isNew:", error);
        });
      }
    }, (error) => {
        console.error("❌ Erro na escuta de consultas:", error);
        toast({ variant: 'destructive', title: 'Erro', description: 'Erro ao carregar consultas.' });
    });
    
    // --- CARREGAMENTO DA AGENDA PESSOAL DO PACIENTE ---
    const patientDocRef = doc(db, 'patients', user.id);
    const unsubscribePatient = onSnapshot(patientDocRef, (doc) => {
        if(doc.exists()) {
            console.log("📅 Agenda pessoal carregada");
            setPatientSchedule(doc.data()?.schedule || '');
        } else {
            console.log("📭 Documento do paciente não encontrado");
        }
    });

    // Função de limpeza para remover os listeners
    return () => {
      console.log("🧹 Limpando listeners do Dashboard");
      unsubscribeDoctors();
      unsubscribeAppointments();
      unsubscribePatient();
    };
  }, [user, toast]);

  // --- FUNÇÃO PARA AGENDAR NOVA CONSULTA ---
  const handleAppointmentBooked = async (newAppointmentData: Omit<Appointment, 'id'>) => {
    console.log("📅 Iniciando agendamento de consulta...");
    const tempId = `temp_${Date.now()}`;
    const tempAppointment = { ...newAppointmentData, id: tempId };
    
    setAppointments(prevAppointments => [...prevAppointments, tempAppointment]);

    try {
      await addDoc(collection(db, "appointments"), newAppointmentData);
      console.log("✅ Consulta agendada com sucesso no Firebase");
      toast({ title: 'Consulta Agendada!', description: `Sua consulta com ${newAppointmentData.doctorName} está confirmada.` });
    } catch (error) {
      console.error("❌ Erro ao agendar consulta:", error);
      toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível agendar a sua consulta.' });
      setAppointments(prevAppointments => prevAppointments.filter(app => app.id !== tempId));
    }
  };
  
  // --- FUNÇÃO PARA ATUALIZAR A AGENDA PESSOAL ---
  const handleScheduleUpdate = async (newSchedule: string) => {
    if (user) {
      try {
        console.log("💾 Salvando agenda pessoal...");
        await updateDoc(doc(db, "patients", user.id), { schedule: newSchedule });
        toast({ title: 'Agenda Atualizada', description: 'A sua agenda pessoal foi guardada.' });
      } catch (error) {
        console.error("❌ Erro ao atualizar agenda:", error);
        toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível guardar a sua agenda.' });
      }
    }
  };

  // --- RENDERIZAÇÃO DO SKELETON ---
  if (isLoading) {
    return (
      <div className="container mx-auto p-4 sm:p-6 md:p-8">
          <Skeleton className="h-8 w-1/2 mb-6" />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2 space-y-8"> 
                <Skeleton className="h-[400px] w-full" /> 
              </div>
              <div className="space-y-8"> 
                <Skeleton className="h-[200px] w-full" /> 
                <Skeleton className="h-[200px] w-full" /> 
              </div>
          </div>
      </div>
    )
  }

  // --- RENDERIZAÇÃO DO COMPONENTE PRINCIPAL ---
  return (
    <div className="container mx-auto p-4 sm:p-6 md:p-8">
      <h1 className="text-3xl font-bold mb-6 font-headline">Bem-vindo(a), {user?.name}!</h1>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
          {generalPractitioner ? (
            <AppointmentScheduler
              doctor={generalPractitioner}
              appointments={appointments}
              onAppointmentBooked={handleAppointmentBooked}
              patientSchedule={patientSchedule}
            />
          ) : (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <p className="text-yellow-800 font-medium">Médico de clínica geral não encontrado.</p>
              <p className="text-yellow-700 text-sm mt-1">Contacte o suporte técnico.</p>
            </div>
          )}
        </div>
        <div className="space-y-8">
          <UpcomingAppointments appointments={appointments} doctors={doctors} />
          <PatientSchedule
            initialSchedule={patientSchedule}
            onUpdate={handleScheduleUpdate}
          />
        </div>
      </div>
    </div>
  );
}