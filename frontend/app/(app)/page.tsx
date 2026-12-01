import { Button } from '@/components/ui/button';

import Link from 'next/link';

import { ArrowRight, Sparkles } from 'lucide-react';

export default function LandingPage() {
  return (
    <div className="relative flex min-h-[calc(100vh-8rem)] flex-col items-center justify-center overflow-hidden text-center">
      <div className="noisy-bg -z-10" />

      <div className="mx-auto max-w-4xl px-4">
        <div className="bg-muted animate-fade-in-down mb-6 inline-flex items-center rounded-lg px-3 py-1 text-sm font-medium">
          <Sparkles className="mr-2 h-4 w-4 text-purple-400" />
          <span>Powered by AI</span>
        </div>

        <h1 className="animate-fade-in-down mb-6 text-5xl font-bold tracking-tighter text-white md:text-7xl">
          Find Your Next Hire, Faster.
        </h1>
        <p className="animate-fade-in-up mx-auto mb-10 max-w-2xl text-lg text-gray-300 md:text-xl">
          Our intelligent platform automates candidate screening and interviews,
          so you can focus on what matters: building the best team.
        </p>
        <div className="animate-fade-in">
          <Link href="/resume">
            <Button
              size="lg"
              className="transform bg-white text-black shadow-lg shadow-purple-500/20 transition-transform hover:scale-105 hover:bg-gray-200"
            >
              Get Started
              <ArrowRight className="ml-2 h-5 w-5" />
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
