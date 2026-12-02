'use client';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';

import { useRef, useState } from 'react';

import { useRouter } from 'next/navigation';

import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery } from 'convex/react';
import {
  ArrowRight,
  Briefcase,
  CheckCircle,
  Mail,
  Phone,
  Upload,
  User,
  XCircle,
} from 'lucide-react';
import { z } from 'zod';

const RESUME_API_URL =
  process.env.NEXT_PUBLIC_RESUME_API_URL ?? 'http://localhost:8000';

const candidateSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  email: z.string().email('Please enter a valid email address'),
  phone: z
    .string()
    .min(1, 'Phone number is required')
    .regex(/^[+]?[1-9][\d]{0,15}$/, 'Please enter a valid phone number'),
  jobId: z.string().min(1, 'Please select a job'),
});

function ScoringResult({
  candidateId,
  scoringError,
  onRetryScoring,
}: {
  candidateId: Id<'candidates'>;
  scoringError: string | null;
  onRetryScoring: () => void;
}) {
  const candidate = useQuery(api.resume.get, { id: candidateId });
  const job = useQuery(
    api.resume.getJob,
    candidate ? { id: candidate.jobId } : 'skip'
  );
  const router = useRouter();

  if (!candidate || candidate.resumeScore === undefined || job === undefined) {
    if (scoringError) {
      return (
        <Card className="mx-auto w-full max-w-2xl p-8 text-center">
          <CardHeader>
            <CardTitle className="text-red-500">
              Resume Scoring Failed
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert variant="destructive">
              <AlertDescription>{scoringError}</AlertDescription>
            </Alert>
            <p className="text-muted-foreground text-sm">
              Your application was saved, but we could not reach the resume
              scoring service.
            </p>
            <Button onClick={onRetryScoring}>Retry Scoring</Button>
          </CardContent>
        </Card>
      );
    }

    return (
      <Card className="mx-auto w-full max-w-2xl p-8 text-center">
        <CardHeader>
          <CardTitle>Analyzing Resume</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center justify-center gap-4">
            <div className="border-primary h-16 w-16 animate-spin rounded-full border-b-4"></div>
            <p className="text-muted-foreground">
              Our AI is analyzing your resume against the job requirements. This
              may take a moment...
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const score = candidate.resumeScore;
  const threshold = job?.resumeThreshold ?? 70;
  const passed = score >= threshold;
  let reasoning: string | undefined;
  if (candidate.resumeSummary) {
    try {
      const parsed = JSON.parse(candidate.resumeSummary);
      reasoning = parsed?.reasoning;
    } catch {
      // Ignore non-JSON summaries
    }
  }

  return (
    <Card className="mx-auto w-full max-w-2xl p-8 text-center">
      <CardHeader>
        <CardTitle>Analysis Complete</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col items-center justify-center gap-4">
          {passed ? (
            <CheckCircle className="h-24 w-24 text-green-500" />
          ) : (
            <XCircle className="h-24 w-24 text-red-500" />
          )}
          <p className="text-2xl font-bold">Your Score: {score}</p>
          <p className="text-muted-foreground text-sm">
            {passed ? 'Passed' : 'Did not pass'} (threshold: {threshold})
          </p>
          <p className="text-muted-foreground mx-auto max-w-md">
            {passed
              ? "Congratulations! You've passed the initial screening. The next step is a short coding challenge."
              : "Thank you for your application. After careful review, we've decided not to move forward at this time."}
          </p>
          {reasoning && (
            <p className="text-muted-foreground bg-muted mx-auto max-w-lg rounded-md p-3 text-left text-sm">
              {reasoning}
            </p>
          )}
          {passed && (
            <Button
              size="lg"
              onClick={() =>
                router.push(`/start-test?candidateId=${candidateId}`)
              }
            >
              Proceed to Coding Round
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default function ResumeUploadForm() {
  const generateUploadUrl = useMutation(api.resume.generateUploadUrl);
  const addCandidate = useMutation(api.resume.addCandidate);
  const jobs = useQuery(api.resume.getJobs);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [scoringError, setScoringError] = useState<string | null>(null);
  const [submittedCandidateId, setSubmittedCandidateId] =
    useState<Id<'candidates'> | null>(null);

  const triggerScoring = async (candidateId: Id<'candidates'>) => {
    setScoringError(null);
    try {
      const res = await fetch(`${RESUME_API_URL}/score-resume/${candidateId}`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
        },
        body: '',
      });

      if (!res.ok) {
        throw new Error(`Resume scoring API error: ${res.status}`);
      }

      const data = await res.json();
      console.log('Scored:', data);
    } catch (error) {
      console.error('Error triggering resume scoring:', error);
      setScoringError(
        error instanceof Error
          ? error.message
          : 'Failed to reach resume scoring service'
      );
    }
  };

  const form = useForm({
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      jobId: '',
    },
    validators: { onChange: candidateSchema },
    onSubmit: async ({ value }) => {
      if (!selectedFile) {
        setSubmitError('Please select a resume file');
        return;
      }

      setSubmitError(null);

      try {
        const postUrl = await generateUploadUrl();

        const result = await fetch(postUrl, {
          method: 'POST',
          headers: { 'Content-Type': selectedFile.type || 'application/pdf' },
          body: selectedFile,
        });

        if (!result.ok) {
          throw new Error('Failed to upload file');
        }

        const { storageId } = await result.json();

        const newCandidateId = await addCandidate({
          storageId,
          name: value.name.trim(),
          email: value.email.trim(),
          phone: value.phone.trim(),
          jobId: value.jobId as Id<'jobs'>,
        });

        form.reset();
        setSelectedFile(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
        setSubmittedCandidateId(newCandidateId);
        await triggerScoring(newCandidateId);
      } catch (error) {
        console.error('Error submitting form:', error);
        setSubmitError(
          error instanceof Error
            ? error.message
            : 'Failed to submit application'
        );
      }
    },
  });

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const allowedTypes = [
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ];
      const lowerName = file.name.toLowerCase();
      const isSupported =
        allowedTypes.includes(file.type) ||
        lowerName.endsWith('.pdf') ||
        lowerName.endsWith('.docx');
      if (!isSupported) {
        setSubmitError('Please select a PDF or DOCX document');
        event.target.value = '';
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        setSubmitError('File size must be less than 5MB');
        event.target.value = '';
        return;
      }

      setSelectedFile(file);
      setSubmitError(null);
    } else {
      setSelectedFile(null);
    }
  };

  if (submittedCandidateId) {
    return (
      <ScoringResult
        candidateId={submittedCandidateId}
        scoringError={scoringError}
        onRetryScoring={() => triggerScoring(submittedCandidateId)}
      />
    );
  }

  return (
    <Card className="mx-auto w-full max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Briefcase className="h-5 w-5" />
          Submit Your Application
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={e => {
            e.preventDefault();
            e.stopPropagation();
            form.handleSubmit();
          }}
          className="space-y-6"
        >
          <form.Field
            name="name"
            validators={{ onChange: candidateSchema.shape.name }}
          >
            {field => (
              <div className="space-y-2">
                <Label htmlFor={field.name} className="flex items-center gap-2">
                  <User className="h-4 w-4" />
                  Full Name *
                </Label>
                <Input
                  id={field.name}
                  type="text"
                  value={field.state.value}
                  onChange={e => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                  placeholder="Enter your full name"
                  className={
                    field.state.meta.errors.length > 0 ? 'border-red-500' : ''
                  }
                />
                {field.getMeta().isTouched && field.state.meta.errors?.[0] && (
                  <Label className="text-destructive mt-1 text-sm">
                    {field.state.meta.errors[0]?.message ??
                      field.state.meta.errors[0]}
                  </Label>
                )}
              </div>
            )}
          </form.Field>

          <form.Field
            name="email"
            validators={{ onChange: candidateSchema.shape.email }}
          >
            {field => (
              <div className="space-y-2">
                <Label htmlFor={field.name} className="flex items-center gap-2">
                  <Mail className="h-4 w-4" />
                  Email Address *
                </Label>
                <Input
                  id={field.name}
                  type="email"
                  value={field.state.value}
                  onChange={e => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                  placeholder="Enter your email address"
                  className={
                    field.state.meta.errors.length > 0 ? 'border-red-500' : ''
                  }
                />
                {field.getMeta().isTouched && field.state.meta.errors?.[0] && (
                  <Label className="text-destructive mt-1 text-sm">
                    {field.state.meta.errors[0]?.message ??
                      field.state.meta.errors[0]}
                  </Label>
                )}
              </div>
            )}
          </form.Field>

          <form.Field
            name="phone"
            validators={{ onChange: candidateSchema.shape.phone }}
          >
            {field => (
              <div className="space-y-2">
                <Label htmlFor={field.name} className="flex items-center gap-2">
                  <Phone className="h-4 w-4" />
                  Phone Number *
                </Label>
                <Input
                  id={field.name}
                  type="tel"
                  value={field.state.value}
                  onChange={e => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                  placeholder="Enter your phone number"
                  className={
                    field.state.meta.errors.length > 0 ? 'border-red-500' : ''
                  }
                />
                {field.getMeta().isTouched && field.state.meta.errors?.[0] && (
                  <Label className="text-destructive mt-1 text-sm">
                    {field.state.meta.errors[0]?.message ??
                      field.state.meta.errors[0]}
                  </Label>
                )}
              </div>
            )}
          </form.Field>

          <form.Field
            name="jobId"
            validators={{ onChange: candidateSchema.shape.jobId }}
          >
            {field => (
              <div className="space-y-2">
                <Label htmlFor={field.name} className="flex items-center gap-2">
                  <Briefcase className="h-4 w-4" />
                  Applying for... *
                </Label>
                <Select
                  onValueChange={field.handleChange}
                  value={field.state.value}
                >
                  <SelectTrigger
                    id={field.name}
                    onBlur={field.handleBlur}
                    className={
                      field.state.meta.errors.length > 0 ? 'border-red-500' : ''
                    }
                  >
                    <SelectValue placeholder="Select a job" />
                  </SelectTrigger>
                  <SelectContent>
                    {jobs?.map(job => (
                      <SelectItem key={job._id} value={job._id}>
                        {job.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {field.getMeta().isTouched && field.state.meta.errors?.[0] && (
                  <Label className="text-destructive mt-1 text-sm">
                    {field.state.meta.errors[0]?.message ??
                      field.state.meta.errors[0]}
                  </Label>
                )}
              </div>
            )}
          </form.Field>

          <div className="space-y-2">
            <Label htmlFor="resume" className="flex items-center gap-2">
              <Upload className="h-4 w-4" />
              Resume *
            </Label>
            <Input
              id="resume"
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hover:cursor-pointer"
            />
            {selectedFile && (
              <p className="text-sm text-green-600">
                Selected: {selectedFile.name} (
                {(selectedFile.size / 1024 / 1024).toFixed(2)} MB)
              </p>
            )}
            <p className="text-xs text-gray-500">
              Accepted formats: PDF, DOCX (Max size: 5MB)
            </p>
          </div>

          {submitError && (
            <Alert variant="destructive">
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          )}

          <form.Subscribe
            selector={state => [state.canSubmit, state.isSubmitting]}
          >
            {([canSubmit, isSubmitting]) => (
              <Button
                type="submit"
                disabled={!canSubmit || isSubmitting || !selectedFile}
                className="w-full"
              >
                {form.state.isSubmitting ? (
                  <>
                    <div className="mr-2 h-4 w-4 animate-spin rounded-full border-b-2 border-white"></div>
                    Submitting...
                  </>
                ) : (
                  <>
                    <Upload className="mr-2 h-4 w-4" />
                    Submit Application
                  </>
                )}
              </Button>
            )}
          </form.Subscribe>
        </form>
      </CardContent>
    </Card>
  );
}
