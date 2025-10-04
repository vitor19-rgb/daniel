// src/components/admin/DoctorsTab.tsx

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { PlusCircle, MoreVertical, Loader2 } from 'lucide-react';
import { Doctor, DayOfWeek } from '@/lib/types';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ScrollArea } from '../ui/scroll-area';
import { Label } from '@/components/ui/label';

// --- NOVAS IMPORTAÇÕES IMPORTANTES ---
import { db, auth as mainAuth } from '@/lib/firebase';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, reauthenticateWithCredential, EmailAuthProvider } from 'firebase/auth';
import { doc, setDoc, deleteDoc } from 'firebase/firestore';
import { useAuth } from '@/hooks/use-auth';

const weekDays: DayOfWeek[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekDaysPT: { [key in DayOfWeek]: string } = {
  Sunday: 'Domingo', Monday: 'Segunda-feira', Tuesday: 'Terça-feira',
  Wednesday: 'Quarta-feira', Thursday: 'Quinta-feira', Friday: 'Sexta-feira', Saturday: 'Sábado',
};

const formSchema = z.object({
  name: z.string().min(1, 'O nome é obrigatório'),
  email: z.string().email('O email é inválido'),
  password: z.string().min(6, 'A senha deve ter pelo menos 6 caracteres.'),
  specialty: z.string().min(1, 'A especialidade é obrigatória'),
  appointmentDuration: z.coerce.number().min(5, 'A duração deve ser de no mínimo 5 minutos'),
  availability: z.array(z.object({
    day: z.string(), enabled: z.boolean(), start: z.string(), end: z.string(),
  })).refine(val => val.some(day => day.enabled), {
    message: 'Pelo menos um dia deve ser selecionado para disponibilidade.'
  })
});

type DoctorFormValues = z.infer<typeof formSchema>;

interface DoctorsTabProps {
  doctors: Doctor[];
  setDoctors: (value: Doctor[] | ((val: Doctor[]) => Doctor[])) => void;
}

export default function DoctorsTab({ doctors }: DoctorsTabProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [doctorDataToCreate, setDoctorDataToCreate] = useState<DoctorFormValues | null>(null);
  const [adminPassword, setAdminPassword] = useState('');
  
  const { toast } = useToast();
  const { user: adminUser } = useAuth();
  const router = useRouter();
  
  const form = useForm<DoctorFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '', email: '', password: '', specialty: '', appointmentDuration: 30,
      availability: weekDays.map(day => ({ day, enabled: false, start: '09:00', end: '17:00' }))
    }
  });

  const { fields } = useFieldArray({ control: form.control, name: 'availability' });

  const onSubmit = (data: DoctorFormValues) => {
    setDoctorDataToCreate(data);
    setIsConfirming(true);
  };
  
  const handleConfirmCreation = async () => {
    if (!doctorDataToCreate || !adminUser || !adminUser.email || !adminPassword) {
      toast({ variant: 'destructive', title: 'Erro', description: 'Dados em falta. A senha é obrigatória.' });
      return;
    }

    setIsCreating(true);

    try {
      const credential = EmailAuthProvider.credential(adminUser.email, adminPassword);
      if (mainAuth.currentUser) {
        await reauthenticateWithCredential(mainAuth.currentUser, credential);
      } else {
        throw new Error("Admin não está autenticado.");
      }
      
      const userCredential = await createUserWithEmailAndPassword(mainAuth, doctorDataToCreate.email, doctorDataToCreate.password);
      const newDoctorAuthUid = userCredential.user.uid;
      
      await signInWithEmailAndPassword(mainAuth, adminUser.email, adminPassword);

      const availabilityObject = doctorDataToCreate.availability.reduce((acc, curr) => {
        if (curr.enabled) { acc[curr.day as DayOfWeek] = { start: curr.start, end: curr.end }; }
        return acc;
      }, {} as Doctor['availability']);

      const newDoctorProfile = {
        id: newDoctorAuthUid, name: doctorDataToCreate.name, email: doctorDataToCreate.email, specialty: doctorDataToCreate.specialty,
        appointmentDuration: doctorDataToCreate.appointmentDuration, availability: availabilityObject, role: 'doctor',
      };
      
      await setDoc(doc(db, "doctors", newDoctorAuthUid), newDoctorProfile);

      toast({ title: 'Médico Adicionado', description: `${doctorDataToCreate.name} foi registado com sucesso.` });
      form.reset();
      setIsFormOpen(false);
    } catch (error: any) {
      console.error("Erro ao adicionar médico:", error);
      const errorMessage = error.code === 'auth/email-already-in-use' ? 'Este email já está a ser utilizado.' : 'Não foi possível adicionar o médico. Verifique se a sua senha de admin está correta.';
      toast({ variant: 'destructive', title: 'Erro', description: errorMessage });
    } finally {
      setIsCreating(false);
      setIsConfirming(false);
      setAdminPassword('');
      setDoctorDataToCreate(null);
    }
  };

  const handleDelete = async (doctorId: string) => {
    try {
      await deleteDoc(doc(db, "doctors", doctorId));
      toast({ variant: 'destructive', title: 'Médico Removido' });
    } catch (error) {
      console.error("Erro ao remover médico:", error);
      toast({ variant: 'destructive', title: 'Erro', description: 'Não foi possível remover o médico.' });
    }
  };

  return (
    <>
      <div className="space-y-4">
        <div className="flex justify-end">
          <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
            <DialogTrigger asChild>
              <Button onClick={() => form.reset()}>
                <PlusCircle className="mr-2 h-4 w-4" /> Adicionar Médico
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-xl max-h-[90vh] flex flex-col">
              <DialogHeader>
                <DialogTitle>Adicionar Novo Médico</DialogTitle>
                <DialogDescription>Preencha os detalhes para registar um novo médico no sistema.</DialogDescription>
              </DialogHeader>
              <div className="flex-1 overflow-y-auto pr-4">
                <Form {...form}>
                  <form id="add-doctor-form" onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Nome Completo</FormLabel><FormControl><Input placeholder="Dr. João da Silva" {...field} /></FormControl><FormMessage /></FormItem>)} />
                      <FormField control={form.control} name="specialty" render={({ field }) => (<FormItem><FormLabel>Especialidade</FormLabel><FormControl><Input placeholder="Clínico Geral" {...field} /></FormControl><FormMessage /></FormItem>)} />
                    </div>
                    <FormField control={form.control} name="email" render={({ field }) => (<FormItem><FormLabel>Email</FormLabel><FormControl><Input type="email" placeholder="medico@email.com" {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="password" render={({ field }) => (<FormItem><FormLabel>Senha</FormLabel><FormControl><Input type="password" placeholder="Defina uma senha inicial" {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="appointmentDuration" render={({ field }) => (<FormItem><FormLabel>Duração da Consulta (minutos)</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormItem>
                      <FormLabel>Disponibilidade</FormLabel>
                      <div className="space-y-2">
                        {fields.map((field, index) => (
                          <div key={field.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-2 border rounded-md">
                            <FormField control={form.control} name={`availability.${index}.enabled`} render={({ field }) => (<FormItem className="flex items-center gap-2 space-y-0"><FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} /></FormControl><FormLabel className="w-24 min-w-max">{weekDaysPT[weekDays[index]]}</FormLabel></FormItem>)} />
                            {form.watch(`availability.${index}.enabled`) && (
                                <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                                  <FormField control={form.control} name={`availability.${index}.start`} render={({ field }) => (<FormItem className="flex-1"><FormLabel className="text-xs">Início</FormLabel><FormControl><Input type="time" {...field} /></FormControl></FormItem>)} />
                                  <FormField control={form.control} name={`availability.${index}.end`} render={({ field }) => (<FormItem className="flex-1"><FormLabel className="text-xs">Fim</FormLabel><FormControl><Input type="time" {...field} /></FormControl></FormItem>)} />
                                </div>
                              )}
                          </div>
                        ))}
                        <FormMessage>{form.formState.errors.availability?.root?.message}</FormMessage>
                      </div>
                    </FormItem>
                  </form>
                </Form>
              </div>
              <DialogFooter className="pt-4 border-t mt-auto">
                <Button type="submit" form="add-doctor-form">Salvar Médico</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
        <div className="border rounded-md">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead className="hidden md:table-cell">Especialidade</TableHead>
                <TableHead className="hidden lg:table-cell">Dias Disponíveis</TableHead>
                <TableHead className="text-right"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {doctors.map(doctor => (
                <TableRow key={doctor.id}>
                  <TableCell className="font-medium">{doctor.name}</TableCell>
                  <TableCell className="hidden md:table-cell">{doctor.specialty}</TableCell>
                  <TableCell className="hidden lg:table-cell">{Object.keys(doctor.availability || {}).map(day => weekDaysPT[day as DayOfWeek] || day).join(', ')}</TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem onClick={() => handleDelete(doctor.id)} className="text-red-600">Excluir</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
              {doctors.length === 0 && (
                <TableRow><TableCell colSpan={4} className="h-24 text-center">Nenhum médico encontrado.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog open={isConfirming} onOpenChange={setIsConfirming}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmar Ação</DialogTitle>
            <DialogDescription>
              Para criar um novo médico, por favor, insira a sua senha de administrador.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-2">
            <Label htmlFor="admin-password">Sua Senha</Label>
            <Input
              id="admin-password"
              type="password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsConfirming(false)}>Cancelar</Button>
            <Button onClick={handleConfirmCreation} disabled={isCreating || adminPassword.length < 6}>
              {isCreating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirmar e Criar Médico
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}