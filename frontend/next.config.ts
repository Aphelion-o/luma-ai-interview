import type { NextConfig } from 'next';

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendRoot = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  outputFileTracingRoot: frontendRoot,
  // `next dev` rewrites AGENTS.md when launched by an AI agent, racing
  // `convex dev` (which also writes it) and crashing on Windows file locks.
  agentRules: false,
  turbopack: {
    root: frontendRoot,
  },
};

export default nextConfig;
