'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { api } from '@/convex/_generated/api';
import { Doc } from '@/convex/_generated/dataModel';

import React from 'react';

import { useQuery } from 'convex/react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface InterviewSummary {
  summary: string;
  transcript: string;
  duration: number;
  totalExchanges: number;
  completedAt: number;
}

const CandidateResultCard = ({
  candidate,
}: {
  candidate: Doc<'candidates'>;
}) => {
  const hasSummary = candidate.interviewSummary !== undefined;
  let summaryData: InterviewSummary | null = null;

  if (hasSummary && candidate.interviewSummary) {
    try {
      summaryData = JSON.parse(candidate.interviewSummary);
    } catch (error) {
      console.error('Failed to parse interview summary:', error);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{candidate.name}</CardTitle>
        <CardDescription>{candidate.email}</CardDescription>
      </CardHeader>
      <CardContent>
        {hasSummary && summaryData ? (
          <Badge>Completed</Badge>
        ) : (
          <div className="flex items-center">
            <div className="mr-2 h-4 w-4 animate-spin rounded-full border-b-2 border-blue-600"></div>
            <Badge variant="secondary">Interview in Progress</Badge>
          </div>
        )}
      </CardContent>
      <CardFooter>
        <Dialog>
          <DialogTrigger asChild>
            <Button disabled={!hasSummary}>View Details</Button>
          </DialogTrigger>
          {summaryData && (
            <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>
                  Interview Summary for {candidate.name}
                </DialogTitle>
                <DialogDescription>
                  Completed on:{' '}
                  {new Date(summaryData.completedAt).toLocaleString()}
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div>
                  <h4 className="font-semibold mb-2">Overall Summary</h4>
                  <div className="prose prose-sm dark:prose-invert max-w-none rounded-md border bg-muted p-3">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {summaryData.summary}
                    </ReactMarkdown>
                  </div>
                </div>
                <div>
                  <h4 className="font-semibold">Transcript</h4>
                  <div className="h-64 overflow-y-auto rounded-md border bg-muted p-2 text-sm">
                    <pre className="whitespace-pre-wrap font-sans">
                      {summaryData.transcript}
                    </pre>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <span className="font-semibold">Duration:</span>{' '}
                    {summaryData.duration.toFixed(2)} mins
                  </div>
                  <div>
                    <span className="font-semibold">Exchanges:</span>{' '}
                    {summaryData.totalExchanges}
                  </div>
                </div>
              </div>
            </DialogContent>
          )}
        </Dialog>
      </CardFooter>
    </Card>
  );
};

const ResultsPage = () => {
  const candidates = useQuery(api.resume.getCandidates);

  if (candidates === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="mx-auto h-12 w-12 animate-spin rounded-full border-b-2 border-blue-600"></div>
          <p className="mt-4 text-muted-foreground">Loading candidates...</p>
        </div>
      </div>
    );
  }

  if (candidates.length === 0) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-semibold">No Candidates Found</h2>
          <p className="text-muted-foreground">
            No candidate data available at the moment.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold">Candidate Results</h1>
        <p className="text-muted-foreground">
          Real-time candidate interview results and summaries
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {candidates.map(candidate => (
          <CandidateResultCard key={candidate._id} candidate={candidate} />
        ))}
      </div>
    </div>
  );
};

export default ResultsPage;
