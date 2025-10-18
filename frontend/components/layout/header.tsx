import { headers } from 'next/headers';
import Image from 'next/image';
import Link from 'next/link';
import { getAppConfig } from '@/lib/utils';
import { ThemeToggle } from '../theme-toggle';

export async function Header() {
  const hdrs = await headers();
  const { companyName, logo, logoDark } = await getAppConfig(hdrs);

  return (
    <header className="border-border/40 bg-background/95 supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50 w-full border-b px-12 backdrop-blur">
      <div className="container flex h-14 max-w-screen-2xl items-center justify-between">
        <Link href="/" className="flex items-center space-x-2">
          {logo && (
            <>
              <Image
                src={logo}
                alt={companyName ?? 'Logo'}
                width={24}
                height={24}
                className="dark:hidden"
              />
              <Image
                src={logoDark ?? logo}
                alt={companyName ?? 'Logo'}
                width={24}
                height={24}
                className="hidden dark:block"
              />
            </>
          )}
          <span className="font-bold">{companyName}</span>
        </Link>
        <ThemeToggle />
      </div>
    </header>
  );
}
