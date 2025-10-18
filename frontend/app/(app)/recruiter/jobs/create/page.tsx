'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import JobForm from '@/app/components/JobForm';

interface JobFormData {
  title: string;
  description: string;
  requirements: string;
}

export default function CreateJobPage() {
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();
  // const { toast } = useToast();

  const handleJobSubmit = async (formData: JobFormData) => {
    setIsLoading(true);

    try {
      // TODO: Replace with your actual API call
      const response = await fetch('/api/jobs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: formData.title,
          description: formData.description,
          requirements: formData.requirements,
          created_at: new Date().toISOString(),
          status: 'active',
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to create job');
      }

      const result = await response.json();

      // toast({
      //   title: 'Success!',
      //   description: 'Job opening created successfully.',
      // });

      // Redirect to jobs list or dashboard after successful creation
      router.push('/recruiter/dashboard');
    } catch (error) {
      console.error('Error creating job:', error);
      // toast({
      //   title: 'Error',
      //   description: 'Failed to create job opening. Please try again.',
      //   variant: 'destructive',
      // });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight">Create New Job Opening</h1>
        <p className="text-muted-foreground mt-2">
          Add a new position to attract the right candidates
        </p>
      </div>

      <JobForm onSubmit={handleJobSubmit} isLoading={isLoading} />
    </div>
  );
}
