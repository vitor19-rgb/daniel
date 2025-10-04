// src/app/doctor/dashboard/page.tsx
'use client';

import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/hooks/use-auth';
import type { Appointment, Doctor, Patient, DayOfWeek } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { format, add, parse, isBefore, startOfDay, isAfter, setHours, setMinutes, getDay, getHours, getMinutes } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Badge } from '@/components/ui/badge';
import { CheckCircle, Send, MoreVertical, Download } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import jsPDF from 'jspdf';
import { Skeleton } from '@/components/ui/skeleton';

// Firebase
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, doc, updateDoc, addDoc, Timestamp, getDocs } from 'firebase/firestore';

export default function DoctorDashboardPage() {
    const { user: doctor } = useAuth();
    const { toast } = useToast();
    
    const [appointments, setAppointments] = useState<Appointment[]>([]);
    const [allAppointments, setAllAppointments] = useState<Appointment[]>([]);
    const [doctors, setDoctors] = useState<Doctor[]>([]);
    const [patients, setPatients] = useState<Map<string, Patient>>(new Map());
    const [isLoading, setIsLoading] = useState(true);

    const [isReferralModalOpen, setIsReferralModalOpen] = useState(false);
    const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
    const [selectedSpecialistId, setSelectedSpecialistId] = useState<string>('');
    const [referralNotes, setReferralNotes] = useState('');

    const [isCompleteModalOpen, setIsCompleteModalOpen] = useState(false);
    const [appointmentToComplete, setAppointmentToComplete] = useState<Appointment | null>(null);
    const [completionNotes, setCompletionNotes] = useState('');

    // Ref para evitar refetch em loop de pacientes
    const fetchedPatientIdsRef = useRef<Set<string>>(new Set());

    useEffect(() => {
        if (!doctor || !doctor.id) {
            console.log("🚫 Médico não autenticado");
            setIsLoading(false);
            return;
        }

        console.log("🩺 Médico logado:", doctor.id, doctor.name);

        // Escuta da coleção de médicos
        const doctorsQuery = query(collection(db, "doctors"));
        const unsubscribeDoctors = onSnapshot(doctorsQuery, (snapshot) => {
            const doctorsData = snapshot.docs.map(d => ({ ...d.data(), id: d.id }) as Doctor);
            console.log("👥 Médicos carregados:", doctorsData.length);
            setDoctors(doctorsData);
        });

        // Escuta da coleção de consultas do médico atual
        const appointmentsQuery = query(
            collection(db, 'appointments'),
            where('doctorId', '==', doctor.id)
        );

        const unsubscribeAppointments = onSnapshot(appointmentsQuery, async (snapshot) => {
            console.log("🔄 Atualização de consultas recebida. Documentos:", snapshot.docs.length);
            
            const appointmentsData = snapshot.docs.map(docSnap => {
                const data = docSnap.data();
                let finalDateTime: string;

                if (data.dateTime && typeof data.dateTime.toDate === 'function') {
                    finalDateTime = (data.dateTime as Timestamp).toDate().toISOString();
                } else {
                    finalDateTime = new Date(data.dateTime).toISOString();
                }

                const appointment = {
                    ...data,
                    id: docSnap.id,
                    dateTime: finalDateTime,
                } as Appointment;

                console.log("📋 Minha consulta:", {
                    id: appointment.id,
                    patientId: appointment.patientId,
                    patientName: appointment.patientName,
                    status: appointment.status,
                    dateTime: appointment.dateTime
                });

                return appointment;
            });

            setAppointments(appointmentsData);

            // Buscar dados dos pacientes relacionados sem loop infinito
            if (appointmentsData.length > 0) {
                const patientIds = [...new Set(appointmentsData.map(app => app.patientId))];
                const newPatientIds = patientIds.filter(id => !fetchedPatientIdsRef.current.has(id));

                console.log("👤 IDs de pacientes para buscar:", newPatientIds);

                if (newPatientIds.length > 0) {
                    try {
                        const patientsQuery = query(collection(db, 'patients'), where('__name__', 'in', newPatientIds));
                        const patientsSnapshot = await getDocs(patientsQuery);
                        
                        console.log("✅ Pacientes encontrados:", patientsSnapshot.docs.length);
                        
                        setPatients(prevPatients => {
                            const newPatientsMap = new Map(prevPatients);
                            patientsSnapshot.forEach(pDoc => {
                                newPatientsMap.set(pDoc.id, { id: pDoc.id, ...pDoc.data() } as Patient);
                                fetchedPatientIdsRef.current.add(pDoc.id);
                            });
                            console.log("🗺️ Mapa de pacientes atualizado:", Array.from(newPatientsMap.keys()));
                            return newPatientsMap;
                        });

                    } catch (err) {
                        console.error("❌ Erro ao buscar pacientes:", err);
                        toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar os pacientes.' });
                    }
                } else {
                    console.log("📭 Nenhum novo paciente para buscar");
                }
            }

            setIsLoading(false);
        }, (error) => {
            console.error("❌ Erro ao buscar consultas:", error);
            toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível carregar as consultas.' });
            setIsLoading(false);
        });

        // Escuta TODAS as consultas do sistema para a lógica de agendamento
        const allAppointmentsQuery = query(collection(db, 'appointments'));
        const unsubscribeAllAppointments = onSnapshot(allAppointmentsQuery, (snapshot) => {
            const allAppointmentsData = snapshot.docs.map(docSnap => {
                const data = docSnap.data();
                let finalDateTime: string;

                if (data.dateTime && typeof data.dateTime.toDate === 'function') {
                    finalDateTime = (data.dateTime as Timestamp).toDate().toISOString();
                } else {
                    finalDateTime = new Date(data.dateTime).toISOString();
                }

                return {
                    ...data,
                    id: docSnap.id,
                    dateTime: finalDateTime,
                } as Appointment;
            });
            console.log("🌐 Todas as consultas do sistema:", allAppointmentsData.length);
            setAllAppointments(allAppointmentsData);
        });

        return () => {
            console.log("🧹 Limpando listeners do Painel do Médico");
            unsubscribeAppointments();
            unsubscribeDoctors();
            unsubscribeAllAppointments();
        };
    }, [doctor?.id, toast]);

    // FUNÇÃO CORRIGIDA: Encontrar próximo horário disponível
    const findNextAvailableSlot = (specialist: Doctor, allSystemAppointments: Appointment[]): Date | null => {
        console.log("🔍 Buscando horário para:", specialist.name);
        console.log("📅 Disponibilidade COMPLETA:", JSON.stringify(specialist.availability, null, 2));
        
        let currentDate = new Date();
        currentDate.setHours(0, 0, 0, 0);
        
        const specialistAppointments = allSystemAppointments
            .filter(app => app.doctorId === specialist.id && app.status === 'upcoming')
            .map(app => new Date(app.dateTime));

        console.log("📋 Consultas do especialista:", specialistAppointments.length);

        // Mapeamento COMPLETO de dias da semana
        const dayMap: { [key: string]: string } = {
            'domingo': 'sunday', 'sunday': 'sunday',
            'segunda': 'monday', 'segunda-feira': 'monday', 'monday': 'monday',
            'terça': 'tuesday', 'terça-feira': 'tuesday', 'tuesday': 'tuesday', 
            'quarta': 'wednesday', 'quarta-feira': 'wednesday', 'wednesday': 'wednesday',
            'quinta': 'thursday', 'quinta-feira': 'thursday', 'thursday': 'thursday',
            'sexta': 'friday', 'sexta-feira': 'friday', 'friday': 'friday',
            'sábado': 'saturday', 'saturday': 'saturday'
        };

        // DEBUG: Verificar TODAS as chaves de disponibilidade
        const availabilityKeys = specialist.availability ? Object.keys(specialist.availability) : [];
        console.log("🔑 Chaves de disponibilidade encontradas:", availabilityKeys);

        // Procura nos próximos 30 dias
        for (let day = 0; day < 30; day++) {
            const searchDate = add(currentDate, { days: day });
            const dayNamePT = format(searchDate, 'EEEE', { locale: ptBR }).toLowerCase();
            const dayNameEN = dayMap[dayNamePT] || dayNamePT;

            console.log(`\n📅 Verificando ${dayNamePT} (${dayNameEN}) - ${format(searchDate, 'dd/MM/yyyy')}`);

            // Tenta encontrar a disponibilidade de várias formas
            let availability = specialist.availability?.[dayNameEN] || 
                              specialist.availability?.[dayNamePT] ||
                              specialist.availability?.[dayNamePT.replace('-feira', '')];

            // Se ainda não encontrou, verifica todas as chaves possíveis
            if (!availability && specialist.availability) {
                const allKeys = Object.keys(specialist.availability);
                const matchingKey = allKeys.find(key => 
                    key.toLowerCase().includes(dayNamePT) || 
                    key.toLowerCase().includes(dayNameEN)
                );
                if (matchingKey) {
                    availability = specialist.availability[matchingKey];
                    console.log("🎯 Encontrado por correspondência parcial:", matchingKey);
                }
            }

            if (availability && availability.start && availability.end) {
                console.log("✅ Horário disponível encontrado:", availability);
                
                const startTime = parse(availability.start, 'HH:mm', searchDate);
                const endTime = parse(availability.end, 'HH:mm', searchDate);
                const appointmentDuration = specialist.appointmentDuration || 30;
                
                let slotTime = new Date(startTime);

                // Se estamos verificando hoje, ajusta para horário atual
                if (day === 0 && isBefore(slotTime, new Date())) {
                    slotTime = new Date();
                    const minutes = slotTime.getMinutes();
                    const roundedMinutes = Math.ceil(minutes / 30) * 30;
                    slotTime.setMinutes(roundedMinutes, 0, 0);
                    
                    // Se passou do horário de fim, continua para o próximo dia
                    if (isAfter(slotTime, endTime)) {
                        console.log("⏰ Horário atual passou do fim do expediente, indo para próximo dia");
                        continue;
                    }
                    
                    console.log("⏰ Ajustado para horário atual:", slotTime);
                }

                console.log(`🕒 Procurando slots entre ${format(startTime, 'HH:mm')} e ${format(endTime, 'HH:mm')}`);

                while (isBefore(slotTime, endTime)) {
                    const slotEnd = add(slotTime, { minutes: appointmentDuration });
                    
                    // Verifica se o slot termina antes do horário de fim
                    if (isAfter(slotEnd, endTime)) {
                        console.log("⏹️ Slot ultrapassa o fim do expediente");
                        break;
                    }

                    // Verifica se o slot está no futuro
                    if (isAfter(slotTime, new Date())) {
                        // Verifica se não há conflito com outras consultas
                        const hasConflict = specialistAppointments.some(app => {
                            const appStart = new Date(app);
                            const appEnd = add(appStart, { minutes: appointmentDuration });
                            
                            const conflict = (slotTime >= appStart && slotTime < appEnd) ||
                                           (slotEnd > appStart && slotEnd <= appEnd) ||
                                           (slotTime <= appStart && slotEnd >= appEnd);
                            
                            if (conflict) {
                                console.log(`❌ Conflito encontrado: ${format(appStart, 'dd/MM/yyyy HH:mm')}`);
                            }
                            return conflict;
                        });

                        if (!hasConflict) {
                            console.log("🎉 HORÁRIO ENCONTRADO:", format(slotTime, 'dd/MM/yyyy HH:mm'));
                            return slotTime;
                        }
                    } else {
                        console.log(`⏭️ Slot no passado: ${format(slotTime, 'HH:mm')}`);
                    }

                    // Avança para o próximo slot
                    slotTime = add(slotTime, { minutes: appointmentDuration });
                }
                
                console.log("📭 Nenhum slot livre encontrado neste dia");
            } else {
                console.log("🚫 Sem disponibilidade registrada para", dayNamePT);
                if (specialist.availability) {
                    console.log("🔍 Chaves disponíveis:", Object.keys(specialist.availability));
                }
            }
        }

        console.log("💥 NENHUM HORÁRIO ENCONTRADO para", specialist.name);
        
        // DEBUG FINAL: Mostrar estrutura completa da disponibilidade
        console.log("🔎 ESTRUTURA COMPLETA DA DISPONIBILIDADE:", {
            specialist: specialist.name,
            availability: specialist.availability,
            availabilityKeys: specialist.availability ? Object.keys(specialist.availability) : []
        });
        
        return null;
    };

    // Função para concluir consulta
    const handleCompleteAppointment = async () => {
        if (!appointmentToComplete) return;

        console.log("✅ Concluindo consulta:", appointmentToComplete.id);

        try {
            const appointmentRef = doc(db, "appointments", appointmentToComplete.id);
            await updateDoc(appointmentRef, {
                status: 'completed',
                notes: completionNotes
            });
            console.log("📝 Consulta concluída com sucesso");
            toast({
                title: 'Consulta Concluída!',
                description: 'A consulta foi marcada como concluída com sucesso.',
            });
        } catch (error) {
            console.error("❌ Erro ao concluir consulta:", error);
            toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível atualizar a consulta.' });
        }
        
        setIsCompleteModalOpen(false);
        setAppointmentToComplete(null);
        setCompletionNotes('');
    };

    // FUNÇÃO ATUALIZADA: Agendamento automático com logs completos
    const handleReferral = async () => {
        if (!selectedAppointment || !selectedSpecialistId || !doctor) {
            console.log("❌ Dados incompletos para encaminhamento");
            toast({ variant: 'destructive', title: 'Erro', description: 'Dados incompletos para o encaminhamento.' });
            return;
        }

        const specialist = doctors.find(doc => doc.id === selectedSpecialistId);
        const patient = patients.get(selectedAppointment.patientId);

        if (!specialist || !patient) {
            console.log("❌ Especialista ou paciente não encontrado");
            toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível encontrar dados do especialista ou paciente.' });
            return;
        }

        console.log("🩺 INICIANDO ENCAMINHAMENTO:");
        console.log("👤 Paciente:", patient.name, "ID:", patient.id);
        console.log("🎯 Especialista:", specialist.name, "Especialidade:", specialist.specialty);

        // 1. Encontrar o próximo horário vago automaticamente
        const nextSlot = findNextAvailableSlot(specialist, allAppointments);

        if (!nextSlot) {
            console.log("❌ Nenhum horário encontrado para o especialista");
            toast({ 
                variant: 'destructive', 
                title: 'Agenda Cheia', 
                description: `Não foi encontrado um horário livre para Dr(a). ${specialist.name} nos próximos 30 dias. Tente outro especialista.` 
            });
            return;
        }

        console.log("✅ Horário encontrado:", format(nextSlot, 'dd/MM/yyyy HH:mm'));

        // 2. Criar o objeto da nova consulta com o horário encontrado
        const newAppointment = {
            patientId: patient.id,
            patientName: patient.name,
            doctorId: specialist.id,
            doctorName: specialist.name,
            dateTime: Timestamp.fromDate(nextSlot),
            status: 'upcoming',
            notes: `Encaminhado por Dr(a). ${doctor.name}. Motivo: ${referralNotes || 'Avaliação solicitada.'}`,
            isNew: true,
            createdAt: Timestamp.now(), // 👈 ADICIONADO para ordenação
        };

        console.log("📦 Nova consulta a ser criada:", newAppointment);

        try {
            // 3. Salvar a nova consulta e atualizar a antiga
            console.log("💾 Salvando nova consulta no Firebase...");
            await addDoc(collection(db, "appointments"), newAppointment);
            
            console.log("📝 Atualizando consulta original...");
            const oldAppointmentRef = doc(db, "appointments", selectedAppointment.id);
            await updateDoc(oldAppointmentRef, {
                status: 'completed',
                notes: `Paciente encaminhado para ${specialist.name} (${specialist.specialty}). Motivo: ${referralNotes || 'N/A'}. Nova consulta: ${format(nextSlot, 'dd/MM/yyyy às HH:mm')}`
            });

            console.log("🎉 ENCAMINHAMENTO CONCLUÍDO COM SUCESSO!");

            toast({
                title: 'Paciente Encaminhado!',
                description: `${patient.name} foi encaminhado para ${specialist.name} no dia ${format(nextSlot, 'PPP', { locale: ptBR })} às ${format(nextSlot, 'p', { locale: ptBR })}.`,
            });
        } catch (error) {
             console.error("❌ Erro ao encaminhar paciente:", error);
             toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível criar o encaminhamento.' });
        }

        setIsReferralModalOpen(false);
        setSelectedSpecialistId('');
        setReferralNotes('');
    };

    const downloadPdf = (appointment: Appointment) => {
        console.log("📄 Gerando PDF para consulta:", appointment.id);
        const docPdf = new jsPDF();
        docPdf.text(`Relatório da Consulta`, 10, 10);
        docPdf.text(`Paciente: ${appointment.patientName}`, 10, 20);
        docPdf.text(`Data: ${format(new Date(appointment.dateTime), 'PPP', { locale: ptBR })}`, 10, 30);
        docPdf.text(`Notas: ${appointment.notes || 'N/A'}`, 10, 40);
        docPdf.save(`consulta-${appointment.patientName}.pdf`);
    };

    const openCompletionModal = (appointment: Appointment) => { 
        console.log("📝 Abrindo modal de conclusão para:", appointment.patientName);
        setAppointmentToComplete(appointment);
        setCompletionNotes(appointment.notes || '');
        setIsCompleteModalOpen(true);
    };
    
    const openReferralModal = (appointment: Appointment) => {
        console.log("🔄 Abrindo modal de encaminhamento para:", appointment.patientName);
        setSelectedAppointment(appointment);
        setSelectedSpecialistId('');
        setReferralNotes('');
        setIsReferralModalOpen(true);
    };

    const getStatusBadge = (status: Appointment['status'], dateTime: string) => { 
        if (status === 'completed') return <Badge variant="success">Concluída</Badge>;
        if (new Date(dateTime) < new Date()) return <Badge variant="destructive">Não Compareceu</Badge>;
        return <Badge variant="secondary">{status}</Badge>;
    };

    const upcomingAppointments = appointments
        .filter(app => app.status === 'upcoming' && new Date(app.dateTime) >= new Date())
        .sort((a, b) => new Date(a.dateTime).getTime() - new Date(b.dateTime).getTime());
    
    const pastAppointments = appointments
        .filter(app => app.status === 'completed' || new Date(app.dateTime) < new Date())
        .sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());

    const specialists = doctors.filter(d => d.specialty.toLowerCase() !== 'clínico geral' && d.id !== doctor?.id);

    console.log("📊 Estatísticas - Próximas:", upcomingAppointments.length, "Passadas:", pastAppointments.length);
    console.log("🎯 Especialistas disponíveis:", specialists.length);

    if (isLoading) {
      return (
        <div className="container mx-auto p-4 sm:p-6 md:p-8">
            <header className="mb-8">
                <h1 className="text-3xl font-bold font-headline">Painel do Médico</h1>
                <p className="text-muted-foreground">A carregar consultas...</p>
            </header>
            <div className="space-y-8">
                <Skeleton className="h-48 w-full" />
                <Skeleton className="h-48 w-full" />
            </div>
        </div>
      );
    }

    return (
        <div className="container mx-auto p-4 sm:p-6 md:p-8">
            <header className="mb-8">
                <h1 className="text-3xl font-bold font-headline">Painel do Médico</h1>
                <p className="text-muted-foreground">Bem-vindo(a), {doctor?.name}! Gerencie suas consultas aqui.</p>
            </header>

            {/* Próximas Consultas */}
            <div className="space-y-8">
                <Card>
                    <CardHeader>
                        <CardTitle>Próximas Consultas</CardTitle>
                        <CardDescription>Estas são as suas consultas agendadas que ainda não ocorreram.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="border rounded-md">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Paciente</TableHead>
                                        <TableHead className="hidden sm:table-cell">Data</TableHead>
                                        <TableHead className="hidden md:table-cell">Hora</TableHead>
                                        <TableHead className="hidden lg:table-cell">Notas Iniciais</TableHead>
                                        <TableHead className="text-right">Ações</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {upcomingAppointments.length > 0 ? (
                                        upcomingAppointments.map(app => (
                                            <TableRow key={app.id}>
                                                <TableCell className="font-medium">
                                                  <div>{app.patientName}</div>
                                                  <div className="text-muted-foreground text-sm sm:hidden">
                                                    {format(new Date(app.dateTime), 'PPP p', { locale: ptBR })}
                                                  </div>
                                                </TableCell>
                                                <TableCell className="hidden sm:table-cell">{format(new Date(app.dateTime), 'PPP', { locale: ptBR })}</TableCell>
                                                <TableCell className="hidden md:table-cell">{format(new Date(app.dateTime), 'p', { locale: ptBR })}</TableCell>
                                                <TableCell className="hidden lg:table-cell text-xs text-muted-foreground max-w-[200px] truncate">{app.notes}</TableCell>
                                                <TableCell className="text-right">
                                                     <DropdownMenu>
                                                        <DropdownMenuTrigger asChild>
                                                            <Button variant="ghost" size="icon">
                                                                <MoreVertical className="h-4 w-4" />
                                                            </Button>
                                                        </DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end">
                                                            <DropdownMenuItem onClick={() => openCompletionModal(app)}>
                                                                <CheckCircle className="mr-2 h-4 w-4" />
                                                                Concluir
                                                            </DropdownMenuItem>
                                                            {doctor?.specialty.toLowerCase() === 'clínico geral' && (
                                                                <DropdownMenuItem onClick={() => openReferralModal(app)}>
                                                                    <Send className="mr-2 h-4 w-4" />
                                                                    Encaminhar
                                                                </DropdownMenuItem>
                                                            )}
                                                            <DropdownMenuSeparator />
                                                            <DropdownMenuItem onClick={() => downloadPdf(app)}>
                                                                <Download className="mr-2 h-4 w-4" />
                                                                Baixar PDF
                                                            </DropdownMenuItem>
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                     ) : (
                                        <TableRow>
                                            <TableCell colSpan={5} className="h-24 text-center">
                                                Nenhuma próxima consulta encontrada.
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>

                {/* Histórico */}
                <Card>
                    <CardHeader>
                        <CardTitle>Histórico de Consultas</CardTitle>
                        <CardDescription>Estas são as suas consultas passadas e concluídas.</CardDescription>
                    </CardHeader>
                    <CardContent>
                         <div className="border rounded-md">
                             <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Paciente</TableHead>
                                        <TableHead className="hidden sm:table-cell">Data</TableHead>
                                        <TableHead className="hidden md:table-cell">Status</TableHead>
                                        <TableHead>Notas Finais</TableHead>
                                        <TableHead className="text-right"></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {pastAppointments.length > 0 ? (
                                        pastAppointments.map(app => (
                                            <TableRow key={app.id} className="text-muted-foreground">
                                                <TableCell className="font-medium">
                                                  <div>{app.patientName}</div>
                                                   <div className="text-muted-foreground text-sm sm:hidden">
                                                    {format(new Date(app.dateTime), 'PPP', { locale: ptBR })}
                                                  </div>
                                                </TableCell>
                                                <TableCell className="hidden sm:table-cell">{format(new Date(app.dateTime), 'PPP', { locale: ptBR })}</TableCell>
                                                <TableCell className="hidden md:table-cell">{getStatusBadge(app.status, app.dateTime)}</TableCell>
                                                <TableCell className="max-w-[150px] sm:max-w-xs truncate">{app.notes ?? 'N/A'}</TableCell>
                                                <TableCell className="text-right">
                                                    <Button variant="ghost" size="icon" onClick={() => downloadPdf(app)}>
                                                        <Download className="h-4 w-4" />
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                        <TableRow>
                                            <TableCell colSpan={5} className="h-24 text-center">
                                                Nenhum histórico de consulta encontrado.
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                         </div>
                    </CardContent>
                </Card>
            </div>

            {/* Modal de Encaminhamento */}
            <Dialog open={isReferralModalOpen} onOpenChange={setIsReferralModalOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Encaminhar Paciente</DialogTitle>
                        <DialogDescription>
                            Selecione um especialista para encaminhar {selectedAppointment?.patientName}. A consulta atual será marcada como concluída.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4 space-y-4">
                        <div className="space-y-2">
                             <Label htmlFor="specialist">Especialista</Label>
                             <Select onValueChange={setSelectedSpecialistId} value={selectedSpecialistId}>
                                 <SelectTrigger id="specialist">
                                     <SelectValue placeholder="Selecione a especialidade" />
                                 </SelectTrigger>
                                 <SelectContent>
                                     {specialists.map(doc => (
                                         <SelectItem key={doc.id} value={doc.id}>
                                             {doc.name} ({doc.specialty})
                                         </SelectItem>
                                     ))}
                                 </SelectContent>
                             </Select>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="referral-notes">Motivo do Encaminhamento (Notas)</Label>
                            <Textarea 
                                id="referral-notes"
                                placeholder="Descreva o motivo clínico para o encaminhamento. Esta nota será visível para o especialista..."
                                value={referralNotes}
                                onChange={(e) => setReferralNotes(e.target.value)}
                            />
                        </div>
                    </div>
                    <DialogFooter className="sm:justify-start">
                         <Button type="button" variant="outline" onClick={() => setIsReferralModalOpen(false)}>Cancelar</Button>
                         <Button type="button" onClick={handleReferral} disabled={!selectedSpecialistId}>Confirmar Encaminhamento</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Modal de Conclusão */}
            <Dialog open={isCompleteModalOpen} onOpenChange={setIsCompleteModalOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Concluir Consulta</DialogTitle>
                        <DialogDescription>
                            Adicione suas anotações finais para a consulta com {appointmentToComplete?.patientName}.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4 space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="completion-notes">Notas da Consulta</Label>
                            <Textarea 
                                id="completion-notes"
                                placeholder="Descreva o diagnóstico, tratamento e observações finais..."
                                value={completionNotes}
                                onChange={(e) => setCompletionNotes(e.target.value)}
                                rows={6}
                            />
                        </div>
                    </div>
                    <DialogFooter className="sm:justify-start">
                         <Button type="button" variant="outline" onClick={() => setIsCompleteModalOpen(false)}>Cancelar</Button>
                         <Button type="button" onClick={handleCompleteAppointment}>Salvar e Concluir</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}