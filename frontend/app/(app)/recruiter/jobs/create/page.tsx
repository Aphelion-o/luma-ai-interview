'use client';

import JobForm, { type JobFormData } from '@/app/components/JobForm';
import { api } from '@/convex/_generated/api';

import { useState } from 'react';

import { useRouter } from 'next/navigation';

import { useMutation } from 'convex/react';
import { toast } from 'sonner';

export default function CreateJobPage() {
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();
  const createJob = useMutation(api.resume.createJob);

  const handleJobSubmit = async (formData: JobFormData) => {
    setIsLoading(true);

    try {
      const jobId = await createJob({
        title: formData.title,
        description: formData.description,
        requirements: formData.requirements,
        resumeThreshold: formData.resumeThreshold,
      });

      toast.success('Job opening created. Now pick its interview rounds.');
      router.push(`/recruiter/jobs/${jobId}/rounds`);
    } catch (error) {
      console.error('Error creating job:', error);
      toast.error(
        error instanceof Error ? error.message : 'Failed to create job opening.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight">
          Create New Job Opening
        </h1>
        <p className="text-muted-foreground mt-2">
          Add a new position to attract the right candidates
        </p>
      </div>

      <JobForm onSubmit={handleJobSubmit} isLoading={isLoading} />
    </div>
  );
}
