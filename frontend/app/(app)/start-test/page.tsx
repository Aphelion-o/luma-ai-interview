'use client';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { useMultiMonitor } from '@/hooks/useMultiMonitor';

import React, { useEffect, useState } from 'react';

import { useRouter, useSearchParams } from 'next/navigation';

import { useMutation, useQuery } from 'convex/react';
import {
  AlertTriangle,
  Camera,
  CheckCircle,
  Code,
  Loader2,
  Maximize,
  Mic,
  XCircle,
} from 'lucide-react';

const SystemCheckItem = ({
  icon: Icon,
  label,
  status,
  isRequired = true,
}: {
  icon: React.ElementType;
  label: string;
  status: boolean;
  isRequired?: boolean;
}) => {
  const getStatusIcon = () => {
    if (status) return <CheckCircle className="w-5 h-5 text-green-500" />;
    if (isRequired) return <XCircle className="w-5 h-5 text-red-500" />;
    return <AlertTriangle className="w-5 h-5 text-yellow-500" />;
  };

  return (
    <div className="flex items-center gap-3 p-2">
      <Icon className="w-5 h-5 text-muted-foreground" />
      <span className="flex-1 text-sm">{label}</span>
      {getStatusIcon()}
    </div>
  );
};

const GuidelineItem = ({ emoji, text }: { emoji: string; text: string }) => (
  <div className="flex items-start gap-3 p-2">
    <span className="text-lg mt-0.5">{emoji}</span>
    <span className="text-sm text-muted-foreground">{text}</span>
  </div>
);

const StartTestPage: React.FC = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const candidateId = searchParams.get(
    'candidateId'
  ) as Id<'candidates'> | null;

  const isMcq = searchParams.get('round') === 'mcq';
  const roundLabel = isMcq ? 'MCQ Assessment' : 'Coding Assessment';

  const candidate = useQuery(
    api.resume.get,
    candidateId ? { id: candidateId } : 'skip'
  );
  const prepareMcq = useMutation(api.mcq.prepare);
  const restartCoding = useMutation(api.coding.restartCodingSession);

  // Start generating MCQ questions while the candidate reads the guidelines.
  useEffect(() => {
    if (isMcq && candidateId) {
      prepareMcq({ candidateId }).catch(error =>
        console.error('Failed to prepare MCQ round:', error)
      );
    }
  }, [isMcq, candidateId, prepareMcq]);

  const [hasAgreedToTerms, setHasAgreedToTerms] = useState(false);
  const [hasSystemCheck, setHasSystemCheck] = useState(false);
  const [systemChecks, setSystemChecks] = useState({
    camera: false,
    microphone: false,
    fullscreen: false,
    javascript: true, // Always true since we're running JS
  });
  const [isLoading, setIsLoading] = useState(false);
  const [monitorChecked, setMonitorChecked] = useState(false);
  const { supported: monitorsSupported, isExtended } = useMultiMonitor();

  useEffect(() => {
    setMonitorChecked(true);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const runChecks = async () => {
      let camera = false;
      let microphone = false;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
        });
        camera = true;
        stream.getTracks().forEach(track => track.stop());
      } catch {
        camera = false;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        microphone = true;
        stream.getTracks().forEach(track => track.stop());
      } catch {
        microphone = false;
      }

      const docEl = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
        mozRequestFullScreen?: () => Promise<void>;
        msRequestFullscreen?: () => Promise<void>;
      };
      const fullscreen = !!(
        docEl.requestFullscreen ||
        docEl.webkitRequestFullscreen ||
        docEl.mozRequestFullScreen ||
        docEl.msRequestFullscreen
      );

      if (!cancelled) {
        setSystemChecks({
          camera,
          microphone,
          fullscreen,
          javascript: true,
        });
        setHasSystemCheck(true);
      }
    };

    void runChecks();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleStartAssessment = async () => {
    if (!candidateId) {
      alert('Candidate ID is missing. Please go back and try again.');
      return;
    }

    if (!hasAgreedToTerms) {
      alert('Please agree to the terms and conditions.');
      return;
    }

    setIsLoading(true);

    // Demo: every Start is a fresh run with a full clock, never a resumed one.
    if (isMcq) {
      try {
        localStorage.removeItem(`mcq-answers:${candidateId}`);
      } catch {
        // Storage can be unavailable; nothing to clear then.
      }
    } else {
      try {
        await restartCoding({ candidateId });
      } catch (error) {
        console.error('Failed to reset coding session:', error);
      }
    }

    // Enable fullscreen before starting
    try {
      await document.documentElement.requestFullscreen();
    } catch (error) {
      console.warn('Could not enable fullscreen:', error);
    }

    router.push(
      isMcq
        ? `/mcq?candidateId=${candidateId}`
        : `/coding?candidateId=${candidateId}`
    );
  };

  const allSystemChecksPass = Object.values(systemChecks).every(check => check);

  if (candidate === undefined) {
    return (
      <div className="min-h-screen bg-slate-950 p-4 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-400" />
      </div>
    );
  }

  if (candidate === null) {
    return (
      <div className="min-h-screen bg-slate-950 p-4 flex items-center justify-center">
        <Card className="w-full max-w-md bg-slate-900 border-slate-800 text-center">
          <CardHeader>
            <CardTitle className="text-2xl text-red-400">
              Candidate Not Found
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-slate-400 mb-6">
              The candidate ID is invalid or missing. Please return to the
              previous page and try again.
            </p>
            <Button onClick={() => router.back()}>Go Back</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 p-4 flex items-center justify-center">
      <Card className="w-full max-w-4xl bg-slate-900 border-slate-800">
        <CardHeader className="text-center pb-8">
          <div className="flex items-center justify-center gap-2 mb-4">
            <Code className="w-8 h-8 text-blue-400" />
            <CardTitle className="text-3xl font-bold text-white">
              {roundLabel}
            </CardTitle>
          </div>
          <CardDescription className="text-slate-400 text-base">
            Please complete the following steps before starting your assessment
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-8">
          {/* Candidate Information */}
          <Card className="bg-slate-800 border-slate-700">
            <CardHeader>
              <CardTitle className="text-xl text-white">
                Candidate Information
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name" className="text-slate-200">
                  Full Name
                </Label>
                <Input
                  id="name"
                  type="text"
                  value={candidate.name}
                  className="bg-slate-900 border-slate-600 text-white placeholder:text-slate-400"
                  readOnly
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email" className="text-slate-200">
                  Email Address
                </Label>
                <Input
                  id="email"
                  type="email"
                  value={candidate.email}
                  className="bg-slate-900 border-slate-600 text-white placeholder:text-slate-400"
                  readOnly
                />
              </div>
            </CardContent>
          </Card>

          {/* System Requirements Check */}
          <Card className="bg-slate-800 border-slate-700">
            <CardHeader>
              <CardTitle className="text-xl text-white">
                System Requirements
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!hasSystemCheck ? (
                <div className="flex items-center justify-center py-8 text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin mr-2" />
                  Checking system requirements...
                </div>
              ) : (
                <div className="space-y-2">
                  <SystemCheckItem
                    icon={Code}
                    label="JavaScript Enabled"
                    status={systemChecks.javascript}
                  />
                  <SystemCheckItem
                    icon={Maximize}
                    label="Fullscreen Support"
                    status={systemChecks.fullscreen}
                  />
                  <SystemCheckItem
                    icon={Camera}
                    label="Camera Access (Recommended)"
                    status={systemChecks.camera}
                    isRequired={false}
                  />
                  <SystemCheckItem
                    icon={Mic}
                    label="Microphone Access (Recommended)"
                    status={systemChecks.microphone}
                    isRequired={false}
                  />
                </div>
              )}
            </CardContent>
          </Card>

          {/* Assessment Guidelines */}
          <Card className="bg-slate-800 border-slate-700">
            <CardHeader>
              <CardTitle className="text-xl text-white">
                Assessment Guidelines
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-1">
                <GuidelineItem
                  emoji="🚫"
                  text="Do not switch tabs or minimize the browser window"
                />
                <GuidelineItem
                  emoji="🚫"
                  text="Do not use external resources or search engines"
                />
                <GuidelineItem
                  emoji="🚫"
                  text="Do not use developer tools or browser console"
                />
                <GuidelineItem
                  emoji="⏱️"
                  text="You will have limited time to complete the assessment"
                />
                <GuidelineItem
                  emoji="👁️"
                  text="Your activity will be monitored for security purposes"
                />
                <GuidelineItem
                  emoji="📹"
                  text="Keep your face visible to the camera throughout the test"
                />
              </div>
            </CardContent>
          </Card>

          {/* Terms and Conditions */}
          <Card className="bg-slate-800 border-slate-700">
            <CardContent className="pt-6">
              <div className="flex items-start gap-3">
                <Checkbox
                  id="terms"
                  checked={hasAgreedToTerms}
                  onCheckedChange={checked =>
                    setHasAgreedToTerms(checked === true)
                  }
                  className="mt-1 data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600"
                />
                <Label
                  htmlFor="terms"
                  className="text-sm text-slate-300 leading-relaxed cursor-pointer"
                >
                  I agree to the terms and conditions and understand that my
                  assessment will be monitored. I confirm that I will not use
                  any external resources and will complete this assessment
                  honestly.
                </Label>
              </div>
            </CardContent>
          </Card>

          {/* Start Button */}
          <div className="flex flex-col items-center gap-4">
            {isExtended === true && (
              <Alert className="max-w-md bg-amber-950/50 border-amber-400/60">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <AlertDescription className="text-amber-100">
                  A second display is connected. Please disconnect extra
                  monitors before starting — using multiple screens will be
                  flagged.
                </AlertDescription>
              </Alert>
            )}

            {monitorChecked && !monitorsSupported && (
              <p className="max-w-md text-center text-xs text-slate-500">
                This browser cannot detect extra monitors.
              </p>
            )}

            {!allSystemChecksPass && (
              <Alert className="max-w-md bg-yellow-900/20 border-yellow-400/50">
                <AlertTriangle className="w-4 h-4 text-yellow-400" />
                <AlertDescription className="text-yellow-200">
                  Some system checks failed. You can still proceed, but some
                  features may not work properly.
                </AlertDescription>
              </Alert>
            )}

            <Button
              onClick={handleStartAssessment}
              disabled={isLoading || !hasAgreedToTerms}
              className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-3 text-lg font-semibold min-w-64 disabled:opacity-50"
              size="lg"
            >
              {isLoading && <Loader2 className="w-5 h-5 animate-spin mr-2" />}
              {isLoading ? 'Starting Assessment...' : `Start ${roundLabel}`}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default StartTestPage;
