// src/components/admin/AdminDashboard.tsx

'use client';

import { useState, useEffect } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import DoctorsTab from "./DoctorsTab";
import PatientsTab from "./PatientsTab";
import { db } from '@/lib/firebase';
import { collection, onSnapshot } from 'firebase/firestore';
import type { Doctor, Patient, Appointment } from "@/lib/types";

export default function AdminDashboard() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const doctorsCollectionRef = collection(db, "doctors");
    const patientsCollectionRef = collection(db, "patients");

    const unsubscribeDoctors = onSnapshot(doctorsCollectionRef, (querySnapshot) => {
      const doctorsData = querySnapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Doctor);
      setDoctors(doctorsData);
      setIsLoading(false);
    });

    const unsubscribePatients = onSnapshot(patientsCollectionRef, (querySnapshot) => {
      const patientsData = querySnapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Patient);
      setPatients(patientsData);
    });

    return () => {
      unsubscribeDoctors();
      unsubscribePatients();
    };
  }, []);

  if (isLoading) {
    return (
      <div className="container mx-auto p-8 text-center">
        <p>A carregar dados do Firebase...</p>
      </div>
    );
  }

  return (
    <Tabs defaultValue="doctors" className="w-full">
      <TabsList className="grid w-full grid-cols-2">
        <TabsTrigger value="doctors">Médicos</TabsTrigger>
        <TabsTrigger value="patients">Pacientes</TabsTrigger>
      </TabsList>
      <TabsContent value="doctors">
        <Card>
          <CardHeader>
            <CardTitle>Médicos</CardTitle>
            <CardDescription>Lista de médicos registados na base de dados.</CardDescription>
          </CardHeader>
          <CardContent>
            <DoctorsTab doctors={doctors} setDoctors={() => {}} /> 
          </CardContent>
        </Card>
      </TabsContent>
      <TabsContent value="patients">
        <Card>
          <CardHeader>
            <CardTitle>Pacientes</CardTitle>
            <CardDescription>Lista de pacientes registados na base de dados.</CardDescription>
          </CardHeader>
          <CardContent>
            <PatientsTab patients={patients} appointments={[]} />
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}