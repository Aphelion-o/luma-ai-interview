'use client';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

import { useState } from 'react';

export interface JobFormData {
  title: string;
  description: string;
  requirements: string;
  resumeThreshold: number;
}

interface JobFormProps {
  onSubmit?: (data: JobFormData) => void;
  initialData?: Partial<JobFormData>;
  isLoading?: boolean;
}

export default function JobForm({
  onSubmit,
  initialData,
  isLoading = false,
}: JobFormProps) {
  const [formData, setFormData] = useState<JobFormData>({
    title: initialData?.title || '',
    description: initialData?.description || '',
    requirements: initialData?.requirements || '',
    resumeThreshold: initialData?.resumeThreshold ?? 70,
  });

  const [errors, setErrors] = useState<
    Partial<Record<keyof JobFormData, string>>
  >({});
  // const { toast } = useToast();

  const validateForm = (): boolean => {
    const newErrors: Partial<Record<keyof JobFormData, string>> = {};

    if (!formData.title.trim()) {
      newErrors.title = 'Job title is required';
    }

    if (!formData.description.trim()) {
      newErrors.description = 'Job description is required';
    }

    if (!formData.requirements.trim()) {
      newErrors.requirements = 'Job requirements are required';
    }

    if (
      !Number.isFinite(formData.resumeThreshold) ||
      formData.resumeThreshold < 0 ||
      formData.resumeThreshold > 100
    ) {
      newErrors.resumeThreshold =
        'Shortlisting threshold must be between 0 and 100';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      // toast({
      //   title: 'Validation Error',
      //   description: 'Please fill in all required fields.',
      //   variant: 'destructive',
      // });
      return;
    }

    if (onSubmit) {
      onSubmit(formData);
    }
  };

  const handleInputChange = (field: keyof JobFormData, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    // Clear error when user starts typing
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: undefined }));
    }
  };

  return (
    <Card className="mx-auto w-full max-w-2xl">
      <CardHeader>
        <CardTitle>Create Job Opening</CardTitle>
        <CardDescription>
          Fill in the details for the new job opening
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="title">Job Title *</Label>
            <Input
              id="title"
              type="text"
              placeholder="e.g. Senior Frontend Developer"
              value={formData.title}
              onChange={e => handleInputChange('title', e.target.value)}
              className={errors.title ? 'border-red-500' : ''}
            />
            {errors.title && (
              <p className="text-sm text-red-500">{errors.title}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Job Description *</Label>
            <Textarea
              id="description"
              placeholder="Describe the role, responsibilities, and what the candidate will be working on..."
              value={formData.description}
              onChange={e => handleInputChange('description', e.target.value)}
              className={`min-h-[120px] ${errors.description ? 'border-red-500' : ''}`}
            />
            {errors.description && (
              <p className="text-sm text-red-500">{errors.description}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="requirements">Job Requirements *</Label>
            <Textarea
              id="requirements"
              placeholder="List the required skills, experience, qualifications, and any specific requirements..."
              value={formData.requirements}
              onChange={e => handleInputChange('requirements', e.target.value)}
              className={`min-h-[120px] ${errors.requirements ? 'border-red-500' : ''}`}
            />
            {errors.requirements && (
              <p className="text-sm text-red-500">{errors.requirements}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="resumeThreshold">
              Shortlisting threshold (0–100)
            </Label>
            <Input
              id="resumeThreshold"
              type="number"
              min={0}
              max={100}
              step={1}
              value={
                Number.isNaN(formData.resumeThreshold)
                  ? ''
                  : formData.resumeThreshold
              }
              onChange={e => {
                const value =
                  e.target.value === '' ? Number.NaN : Number(e.target.value);
                setFormData(prev => ({ ...prev, resumeThreshold: value }));
                if (errors.resumeThreshold) {
                  setErrors(prev => ({ ...prev, resumeThreshold: undefined }));
                }
              }}
              className={errors.resumeThreshold ? 'border-red-500' : ''}
            />
            <p className="text-muted-foreground text-sm">
              Candidates scoring at or above this threshold advance to the
              coding round (default: 70).
            </p>
            {errors.resumeThreshold && (
              <p className="text-sm text-red-500">{errors.resumeThreshold}</p>
            )}
          </div>

          <div className="flex gap-4 pt-4">
            <Button type="submit" disabled={isLoading} className="flex-1">
              {isLoading ? 'Creating...' : 'Create Job Opening'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setFormData({
                  title: '',
                  description: '',
                  requirements: '',
                  resumeThreshold: 70,
                });
                setErrors({});
              }}
            >
              Clear
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
