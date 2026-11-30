// Copyright 2026 DgVerse LLP
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//    http://www.apache.org/licenses/LICENSE-2.0

import { getApiConfig } from '../runtimeConfig';
import type {
  AgentOnboarding,
  AgentRecord,
  AuditFilters,
  AuditLogPage,
  EnrollmentTokenInput,
  RevokedAgent,
  VcFilters,
  VCSummary,
  VCResponse,
} from './types';

const { apiBaseUrl, adminApiKey } = getApiConfig();

function buildUrl(path: string, query?: Record<string, string | number | undefined>): string {
  const url = new URL(path, apiBaseUrl || window.location.origin);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

/**
 * How a request's auth header gets set, and what to do on a 401 — pluggable
 * so a downstream product (e.g. one layering hosted accounts on top) can
 * swap in bearer-token/refresh behavior via setAuthHeaderStrategy() without
 * forking this file or any page component that calls `api.*`. Default
 * behavior (below) is exactly the original self-hosted, admin-key-only
 * client.
 */
export interface AuthHeaderStrategy {
  apply(headers: Headers): void;
  /** Called once on a 401. Return true to retry the original request. */
  handleUnauthorized?(): Promise<boolean>;
}

let authHeaderStrategy: AuthHeaderStrategy = {
  apply(headers) {
    if (adminApiKey) headers.set('x-admin-api-key', adminApiKey);
  },
};

/** A refused request: the server's message, and its HTTP status. */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function setAuthHeaderStrategy(strategy: AuthHeaderStrategy): void {
  authHeaderStrategy = strategy;
}

async function requestJson<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    query?: Record<string, string | number | undefined>;
    expectJsonArray?: boolean;
  } = {},
): Promise<T> {
  const url = buildUrl(path, options.query);
  const method = options.method ?? 'GET';

  const send = () => {
    const headers = new Headers();
    if (options.body !== undefined) headers.set('content-type', 'application/json');
    authHeaderStrategy.apply(headers);
    const requestInit: RequestInit = { method, headers };
    if (options.body !== undefined) requestInit.body = JSON.stringify(options.body);
    return fetch(url, requestInit);
  };

  let response = await send();

  if (response.status === 401 && authHeaderStrategy.handleUnauthorized) {
    const retried = await authHeaderStrategy.handleUnauthorized();
    if (retried) response = await send();
  }

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const payload = (await response.json()) as { error?: { message?: string } };
      message = payload.error?.message ?? message;
    } catch {
      // Ignore non-JSON error payloads.
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = (await response.json()) as T;
  if (options.expectJsonArray && !Array.isArray(payload)) {
    throw new Error('Unexpected response shape');
  }
  return payload;
}

export const api = {
  listAgents: async (filters?: VcFilters): Promise<VCSummary[]> =>
    filters
      ? requestJson<VCSummary[]>('/v1/vcs', { query: { ...filters } })
      : requestJson<VCSummary[]>('/v1/vcs'),
  getAgent: async (vcId: string): Promise<VCResponse> =>
    requestJson<VCResponse>(`/v1/vcs/${encodeURIComponent(vcId)}`),
  /** Revokes one credential (a VC by its id), not the agent: see revokeAgentByDid for that. */
  revokeAgent: async (vcId: string): Promise<{ vcId: string; revoked: true; revokedAt: string }> =>
    requestJson(`/v1/vcs/${encodeURIComponent(vcId)}/revoke`, { method: 'POST' }),
  /**
   * Revokes the agent itself: every base visa it holds and every visa it
   * passed on (with every one below them); Helix stops serving its DID
   * document and card. Cannot be undone. Only for an agent created here
   * (one with a custody record); any other answers 404.
   */
  revokeAgentByDid: async (agentDid: string): Promise<RevokedAgent> =>
    requestJson<RevokedAgent>(`/v1/agents/${encodeURIComponent(agentDid)}/revoke`, { method: 'POST' }),
  /** The agent's custody record, which names it. Only for an agent created here; any other answers 404. */
  getAgentRecord: async (agentDid: string): Promise<AgentRecord> =>
    requestJson<AgentRecord>(`/v1/agents/${encodeURIComponent(agentDid)}/custody`),
  /**
   * Whether the DID is deactivated, as Revoke agent leaves it: GET
   * /v1/dids/:did answers 410 then. Rejects on any other refusal.
   */
  isDidDeactivated: async (did: string): Promise<boolean> => {
    try {
      await requestJson(`/v1/dids/${encodeURIComponent(did)}`);
      return false;
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 410) return true;
      throw err;
    }
  },
  /**
   * Creates a self-custody agent (KYA-OS story F-3): POST /v1/agents with
   * keyCustody self and a Helix-hosted did:web. helixid holds no agent keys;
   * the agent generates its own with `helix init` and the returned token.
   */
  createAgent: async (input: EnrollmentTokenInput): Promise<AgentOnboarding> =>
    requestJson<AgentOnboarding>('/v1/agents', {
      method: 'POST',
      body: {
        name: input.agentName,
        scopes: input.requestedScopes,
        keyCustody: 'self',
        didHosting: 'helix',
        ...(input.requestedDomains?.length ? { requestedDomains: input.requestedDomains } : {}),
        ...(input.maxDelegationDepth !== undefined ? { maxDelegationDepth: input.maxDelegationDepth } : {}),
        ...(input.discoverable !== undefined ? { discoverable: input.discoverable } : {}),
      },
    }),
  getAuditLog: async (filters?: AuditFilters): Promise<AuditLogPage> =>
    filters
      ? requestJson<AuditLogPage>('/v1/audit-log', { query: { ...filters } })
      : requestJson<AuditLogPage>('/v1/audit-log'),
};

export type Api = typeof api;
