'use client';

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

import { CheckCircle, XCircle } from 'lucide-react';

export interface TestCase {
  name: string;
  input?: string;
  expectedOutput?: string;
  hidden?: boolean;
  status: 'passed' | 'failed' | 'pending';
}

interface TestCasesProps {
  testCases: TestCase[];
}

const TestCases: React.FC<TestCasesProps> = ({ testCases }) => {
  return (
    <Card className="h-full rounded-none border-r-0 border-b-0 border-slate-800 bg-slate-900">
      <CardHeader className="border-b border-slate-800 pb-3">
        <CardTitle className="flex items-center gap-2 text-white">
          Test Cases
        </CardTitle>
      </CardHeader>
      <CardContent className="h-full p-0">
        <Accordion type="single" collapsible className="w-full">
          {testCases.map((testCase, index) => (
            <AccordionItem value={`item-${index}`} key={index}>
              <AccordionTrigger className="px-4 py-2 text-sm font-medium text-white">
                <div className="flex items-center gap-2">
                  {testCase.status === 'passed' && (
                    <CheckCircle className="h-4 w-4 text-green-500" />
                  )}
                  {testCase.status === 'failed' && (
                    <XCircle className="h-4 w-4 text-red-500" />
                  )}
                  {testCase.status === 'pending' && (
                    <div className="h-4 w-4 rounded-full bg-slate-500" />
                  )}
                  <span>{testCase.name}</span>
                  {testCase.hidden && (
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                      Hidden
                    </span>
                  )}
                </div>
              </AccordionTrigger>
              <AccordionContent className="px-4 pb-4 text-sm text-slate-400">
                {testCase.hidden ? (
                  <p className="text-xs italic text-slate-500">Hidden</p>
                ) : (
                  <div className="space-y-2">
                    <div>
                      <p className="font-semibold">Input:</p>
                      <pre className="font-mono text-xs whitespace-pre-wrap">
                        {testCase.input ?? 'Hidden'}
                      </pre>
                    </div>
                    <div>
                      <p className="font-semibold">Expected Output:</p>
                      <pre className="font-mono text-xs whitespace-pre-wrap">
                        {testCase.expectedOutput ?? 'Hidden'}
                      </pre>
                    </div>
                  </div>
                )}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </CardContent>
    </Card>
  );
};

export default TestCases;
