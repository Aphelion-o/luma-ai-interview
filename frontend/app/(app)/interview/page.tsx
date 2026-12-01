import { App } from '@/components/app';
import { Id } from '@/convex/_generated/dataModel';
import { getAppConfig } from '@/lib/utils';

import { headers } from 'next/headers';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const hdrs = await headers();
  const appConfig = await getAppConfig(hdrs);
  const resolvedSearchParams = await searchParams;
  const rawCandidateId = resolvedSearchParams?.candidateId;
  const candidateId = (
    Array.isArray(rawCandidateId) ? rawCandidateId[0] : rawCandidateId
  ) as Id<'candidates'> | undefined;

  return <App appConfig={appConfig} candidateId={candidateId} />;
}
