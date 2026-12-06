import { ConnectionDetails } from '@/app/api/connection-details/route';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { AppConfig } from '@/lib/types';

import { useCallback, useEffect, useState } from 'react';

import { useQuery } from 'convex/react';
import { decodeJwt } from 'jose';

const ONE_MINUTE_IN_MILLISECONDS = 60 * 1000;

async function requestConnectionDetails(
  appConfig: AppConfig,
  candidateId?: Id<'candidates'>,
  participantName?: string
): Promise<ConnectionDetails> {
  const url = new URL(
    process.env.NEXT_PUBLIC_CONN_DETAILS_ENDPOINT ?? '/api/connection-details',
    window.location.origin
  );

  const res = await fetch(url.toString(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sandbox-Id': appConfig.sandboxId ?? '',
    },
    body: JSON.stringify({
      room_config: appConfig.agentName
        ? {
            agents: [{ agent_name: appConfig.agentName }],
          }
        : undefined,
      candidateId,
      participantName,
      voiceMode:
        new URLSearchParams(window.location.search).get('voice') ?? undefined,
    }),
  });

  if (!res.ok) {
    throw new Error(`Connection details request failed: ${res.status}`);
  }

  return (await res.json()) as ConnectionDetails;
}

export default function useConnectionDetails(
  appConfig: AppConfig,
  candidateId?: Id<'candidates'>
) {
  const [connectionDetails, setConnectionDetails] =
    useState<ConnectionDetails | null>(null);

  const candidate = useQuery(
    api.resume.get,
    candidateId ? { id: candidateId } : 'skip'
  );
  const candidateName = candidate?.name;

  const fetchConnectionDetails = useCallback(async () => {
    try {
      const data = await requestConnectionDetails(
        appConfig,
        candidateId,
        candidateName
      );
      setConnectionDetails(data);
      return data;
    } catch (error) {
      console.error('Error fetching connection details:', error);
      throw new Error('Error fetching connection details!');
    }
  }, [appConfig, candidateName, candidateId]);

  useEffect(() => {
    if (candidateId && !candidate) {
      return;
    }

    let cancelled = false;

    requestConnectionDetails(appConfig, candidateId, candidate?.name)
      .then(data => {
        if (!cancelled) {
          setConnectionDetails(data);
        }
      })
      .catch(error => {
        console.error('Error fetching connection details:', error);
      });

    return () => {
      cancelled = true;
    };
  }, [appConfig, candidate, candidateId]);

  const isConnectionDetailsExpired = useCallback(() => {
    const token = connectionDetails?.participantToken;
    if (!token) {
      return true;
    }

    const jwtPayload = decodeJwt(token);
    if (!jwtPayload.exp) {
      return true;
    }
    const expiresAt = new Date(
      jwtPayload.exp * 1000 - ONE_MINUTE_IN_MILLISECONDS
    );

    const now = new Date();
    return expiresAt <= now;
  }, [connectionDetails?.participantToken]);

  const existingOrRefreshConnectionDetails = useCallback(async () => {
    if (isConnectionDetailsExpired() || !connectionDetails) {
      return fetchConnectionDetails();
    }
    return connectionDetails;
  }, [connectionDetails, fetchConnectionDetails, isConnectionDetailsExpired]);

  return {
    connectionDetails,
    refreshConnectionDetails: fetchConnectionDetails,
    existingOrRefreshConnectionDetails,
  };
}
