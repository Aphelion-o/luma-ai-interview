'use client';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

import { useRouter } from 'next/navigation';

import { CheckCircle } from '@phosphor-icons/react';

export default function InterviewCompletePage() {
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md text-center shadow-lg">
        <CardHeader className="p-8">
          <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-green-100">
            <CheckCircle size={64} weight="bold" className="text-green-600" />
          </div>
          <CardTitle className="text-3xl font-bold">
            Interview Complete
          </CardTitle>
          <CardDescription className="pt-2 text-lg">
            Thank you for your time.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-8 pt-0">
          <p className="text-muted-foreground">
            The hiring team will review your session and be in touch with the
            next steps.
          </p>
          <Button onClick={() => router.push('/')} className="mt-8 w-full">
            Back to Home
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
