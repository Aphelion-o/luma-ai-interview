import type { AppConfig } from './lib/types';

export const APP_CONFIG_DEFAULTS: AppConfig = {
  companyName: 'Luma',
  pageTitle: 'Smart Interview',
  pageDescription: 'AI Based Interview Platform',

  supportsChatInput: true,
  supportsVideoInput: true,
  supportsScreenShare: false,
  isPreConnectBufferEnabled: true,

  logo: '/logo.svg',
  accent: '#002cf2',
  logoDark: '/logo.svg',
  accentDark: '#1fd5f9',
  startButtonText: 'Start call',

  agentName: undefined,
};
