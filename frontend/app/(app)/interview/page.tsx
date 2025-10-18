import { headers } from 'next/headers';
import { App } from '@/components/app';
import { Id } from '@/convex/_generated/dataModel';
import { getAppConfig } from '@/lib/utils';

export default async function Page({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  const hdrs = await headers();
  const appConfig = await getAppConfig(hdrs);
  const candidateId = searchParams?.candidateId as Id<'candidates'> | undefined;

  return <App appConfig={appConfig} candidateId={candidateId} />;
}
