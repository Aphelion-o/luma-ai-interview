'use client';

import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import {
  Briefcase,
  ClipboardList,
  FilePlus2,
  LayoutDashboard,
  Sparkles,
} from 'lucide-react';

const links = [
  {
    href: '/resume',
    label: 'Apply',
    icon: <Briefcase className="h-4 w-4" />,
  },
  {
    href: '/recruiter/dashboard',
    label: 'Dashboard',
    icon: <LayoutDashboard className="h-4 w-4" />,
  },
  {
    href: '/recruiter/copilot',
    label: 'Copilot',
    icon: <Sparkles className="h-4 w-4" />,
  },
  {
    href: '/recruiter/jobs/create',
    label: 'Post Job',
    icon: <FilePlus2 className="h-4 w-4" />,
  },
  {
    href: '/coding/result',
    label: 'Results',
    icon: <ClipboardList className="h-4 w-4" />,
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
            pathname === href
              ? 'bg-muted hover:bg-muted'
              : 'hover:bg-transparent hover:underline',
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
