'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Briefcase, Code, TestTube } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const links = [
  {
    href: '/resume',
    label: 'Resume',
    icon: <Briefcase className="h-4 w-4" />,
  },
  {
    href: '/coding',
    label: 'Coding',
    icon: <Code className="h-4 w-4" />,
  },
  {
    href: '/start-test',
    label: 'Start Test',
    icon: <TestTube className="h-4 w-4" />,
  },
];

export function Navbar() {
  const pathname = usePathname();

  return (
    <nav className="flex items-center space-x-2 lg:space-x-4">
      {links.map(({ href, label, icon }) => (
        <Link
          key={href}
          href={href}
          className={cn(
            buttonVariants({ variant: 'ghost' }),
            pathname === href ? 'bg-muted hover:bg-muted' : 'hover:bg-transparent hover:underline',
            'justify-start'
          )}
        >
          {icon}
          <span className="ml-2">{label}</span>
        </Link>
      ))}
    </nav>
  );
}
