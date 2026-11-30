// Copyright 2026 DgVerse LLP
import { describe, it, expect, vi, beforeEach } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn());

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

function headersOf(init: RequestInit | undefined): Headers {
  return new Headers(init?.headers);
}

async function importApi() {
  vi.resetModules();
  return import('../../src/api/client');
}

describe('api/client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete window.__HELIXID_CONFIG__;
    vi.unstubAllEnvs();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
  });

  describe('auth header strategy (default: admin-key only)', () => {
    it('sends the admin key on every request by default', async () => {
      window.__HELIXID_CONFIG__ = { ADMIN_API_KEY: 'admin-key' };
      fetchMock.mockResolvedValueOnce(jsonResponse([]));
      const { api } = await importApi();

      await api.listAgents();

      const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
      expect(headersOf(init).get('x-admin-api-key')).toBe('admin-key');
      expect(headersOf(init).get('authorization')).toBeNull();
    });

    it('lets a downstream product override the auth header via setAuthHeaderStrategy', async () => {
      const { api, setAuthHeaderStrategy } = await importApi();
      setAuthHeaderStrategy({
        apply: (headers) => headers.set('authorization', 'Bearer custom-token'),
      });
      fetchMock.mockResolvedValueOnce(jsonResponse([]));

      await api.listAgents();

      const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
      expect(headersOf(init).get('authorization')).toBe('Bearer custom-token');
    });

    it('calls handleUnauthorized on a 401 and retries once if it returns true', async () => {
      const { api, setAuthHeaderStrategy } = await importApi();
      const handleUnauthorized = vi.fn().mockResolvedValue(true);
      setAuthHeaderStrategy({ apply: () => {}, handleUnauthorized });
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ error: { message: 'expired' } }, 401))
        .mockResolvedValueOnce(jsonResponse([{ vcId: 'vc:1' }]));

      await expect(api.listAgents()).resolves.toEqual([{ vcId: 'vc:1' }]);
      expect(handleUnauthorized).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('configuration', () => {
    it('prefers runtime config injected via window.__HELIXID_CONFIG__', async () => {
      window.__HELIXID_CONFIG__ = {
        API_BASE_URL: 'http://runtime:4000',
        ADMIN_API_KEY: 'runtime-key',
      };
      fetchMock.mockResolvedValueOnce(jsonResponse([]));
      const { api } = await importApi();

      await api.listAgents({ status: 'active' });

      const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
      expect(fetchMock).toHaveBeenCalledWith(
        'http://runtime:4000/v1/vcs?status=active',
        expect.objectContaining({ method: 'GET' }),
      );
      expect(headersOf(init).get('x-admin-api-key')).toBe('runtime-key');
    });

    it('falls back to VITE_* env vars for local dev', async () => {
      vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:4000');
      vi.stubEnv('VITE_ADMIN_API_KEY', 'dev-key');
      fetchMock.mockResolvedValueOnce(jsonResponse([]));
      const { api } = await importApi();

      await api.listAgents();

      const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
      expect(fetchMock).toHaveBeenCalledWith(
        'http://localhost:4000/v1/vcs',
        expect.objectContaining({ method: 'GET' }),
      );
      expect(headersOf(init).get('x-admin-api-key')).toBe('dev-key');
    });
  });

  describe('api surface', () => {
    it('listAgents calls GET /v1/vcs', async () => {
      const { api } = await importApi();
      const origin = window.location.origin;
      fetchMock.mockResolvedValueOnce(jsonResponse([{ vcId: 'vc:1' }]));

      await expect(api.listAgents({ status: 'active' })).resolves.toEqual([{ vcId: 'vc:1' }]);
      expect(fetchMock).toHaveBeenCalledWith(
        `${origin}/v1/vcs?status=active`,
        expect.objectContaining({ method: 'GET' }),
      );

      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: 'list failed' } }),
      } as Response);
      await expect(api.listAgents()).rejects.toThrow('list failed');
    });

    it('getAgent calls GET /v1/vcs/:vcId', async () => {
      const { api } = await importApi();
      const origin = window.location.origin;
      fetchMock.mockResolvedValueOnce(jsonResponse({ vcId: 'vc:1' }));

      await expect(api.getAgent('vc:1')).resolves.toEqual({ vcId: 'vc:1' });
      expect(fetchMock).toHaveBeenCalledWith(
        `${origin}/v1/vcs/vc%3A1`,
        expect.objectContaining({ method: 'GET' }),
      );

      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({ error: { message: 'not found' } }),
      } as Response);
      await expect(api.getAgent('vc:x')).rejects.toThrow('not found');
    });

    it('revokeAgent calls POST /v1/vcs/:vcId/revoke', async () => {
      const { api } = await importApi();
      const origin = window.location.origin;
      fetchMock.mockResolvedValueOnce(jsonResponse({ vcId: 'vc:1', revoked: true }));

      await expect(api.revokeAgent('vc:1')).resolves.toEqual({ vcId: 'vc:1', revoked: true });
      expect(fetchMock).toHaveBeenCalledWith(
        `${origin}/v1/vcs/vc%3A1/revoke`,
        expect.objectContaining({ method: 'POST' }),
      );

      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({ error: { message: 'already revoked' } }),
      } as Response);
      await expect(api.revokeAgent('vc:1')).rejects.toThrow('already revoked');
    });

    it('revokeAgentByDid revokes the agent itself with POST /v1/agents/:did/revoke', async () => {
      const { api } = await importApi();
      const origin = window.location.origin;
      const revoked = { did: 'did:web:h:agents:1', didDeactivated: true, revokedAttestations: ['vc:1'], revokedLinks: [] };
      fetchMock.mockResolvedValueOnce(jsonResponse(revoked));

      await expect(api.revokeAgentByDid('did:web:h:agents:1')).resolves.toEqual(revoked);
      expect(fetchMock).toHaveBeenCalledWith(
        `${origin}/v1/agents/did%3Aweb%3Ah%3Aagents%3A1/revoke`,
        expect.objectContaining({ method: 'POST' }),
      );

      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({ error: { message: 'Agent not found' } }),
      } as Response);
      await expect(api.revokeAgentByDid('did:web:h:agents:2')).rejects.toThrow('Agent not found');
    });

    it('getAgentRecord reads the custody record with GET /v1/agents/:did/custody', async () => {
      const { api } = await importApi();
      const origin = window.location.origin;
      fetchMock.mockResolvedValueOnce(jsonResponse({ did: 'did:web:h:agents:1', name: 'billing', status: 'active' }));

      await expect(api.getAgentRecord('did:web:h:agents:1')).resolves.toEqual({
        did: 'did:web:h:agents:1',
        name: 'billing',
        status: 'active',
      });
      expect(fetchMock).toHaveBeenCalledWith(
        `${origin}/v1/agents/did%3Aweb%3Ah%3Aagents%3A1/custody`,
        expect.objectContaining({ method: 'GET' }),
      );
    });

    it('isDidDeactivated reads GET /v1/dids/:did: 410 is deactivated, any other refusal rejects', async () => {
      const { api, ApiError } = await importApi();
      const origin = window.location.origin;
      fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'did:web:h:agents:1' }));
      await expect(api.isDidDeactivated('did:web:h:agents:1')).resolves.toBe(false);
      expect(fetchMock).toHaveBeenCalledWith(
        `${origin}/v1/dids/did%3Aweb%3Ah%3Aagents%3A1`,
        expect.objectContaining({ method: 'GET' }),
      );

      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 410,
        json: async () => ({ error: { message: 'DID is deactivated' } }),
      } as Response);
      await expect(api.isDidDeactivated('did:web:h:agents:1')).resolves.toBe(true);

      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({ error: { message: 'DID not found' } }),
      } as Response);
      const refusal = api.isDidDeactivated('did:web:h:agents:2');
      await expect(refusal).rejects.toBeInstanceOf(ApiError);
      await expect(refusal).rejects.toMatchObject({ status: 404, message: 'DID not found', name: 'ApiError' });

      fetchMock.mockRejectedValueOnce(new TypeError('network down'));
      await expect(api.isDidDeactivated('did:web:h:agents:3')).rejects.toThrow('network down');
    });

    it('createAgent creates a self-custody, Helix-hosted agent with POST /v1/agents', async () => {
      const { api } = await importApi();
      const origin = window.location.origin;
      const created = { did: 'did:web:h:agents:1', enrollmentToken: 'enroll:abc', keyCustody: 'self' };
      fetchMock.mockResolvedValueOnce(jsonResponse(created));

      await expect(
        api.createAgent({ agentName: 'billing', requestedScopes: ['read:orders'], requestedDomains: ['example.com'], maxDelegationDepth: 1 }),
      ).resolves.toEqual(created);
      expect(fetchMock).toHaveBeenCalledWith(
        `${origin}/v1/agents`,
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            name: 'billing',
            scopes: ['read:orders'],
            keyCustody: 'self',
            didHosting: 'helix',
            requestedDomains: ['example.com'],
            maxDelegationDepth: 1,
          }),
        }),
      );

      fetchMock.mockResolvedValueOnce(jsonResponse(created));
      await api.createAgent({ agentName: 'plain', requestedScopes: ['read:orders'], requestedDomains: [] });
      expect(fetchMock).toHaveBeenLastCalledWith(
        `${origin}/v1/agents`,
        expect.objectContaining({ body: JSON.stringify({ name: 'plain', scopes: ['read:orders'], keyCustody: 'self', didHosting: 'helix' }) }),
      );

      // Registry v3: the "Make discoverable" choice goes with it.
      fetchMock.mockResolvedValueOnce(jsonResponse(created));
      await api.createAgent({ agentName: 'quiet', requestedScopes: ['read:orders'], discoverable: false });
      expect(fetchMock).toHaveBeenLastCalledWith(
        `${origin}/v1/agents`,
        expect.objectContaining({ body: JSON.stringify({ name: 'quiet', scopes: ['read:orders'], keyCustody: 'self', didHosting: 'helix', discoverable: false }) }),
      );

      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ error: { message: 'bad scopes' } }),
      } as Response);
      await expect(api.createAgent({ agentName: 'x', requestedScopes: [] })).rejects.toThrow('bad scopes');
    });

    it('getAuditLog calls GET /v1/audit-log', async () => {
      const { api } = await importApi();
      const origin = window.location.origin;
      fetchMock.mockResolvedValueOnce(jsonResponse({ items: [{ id: '1' }], nextCursor: 'c1' }));

      await expect(api.getAuditLog({ limit: 20, cursor: 'c0' })).resolves.toEqual({ items: [{ id: '1' }], nextCursor: 'c1' });
      expect(fetchMock).toHaveBeenCalledWith(
        `${origin}/v1/audit-log?limit=20&cursor=c0`,
        expect.objectContaining({ method: 'GET' }),
      );

      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: { message: 'audit down' } }),
      } as Response);
      await expect(api.getAuditLog()).rejects.toThrow('audit down');
    });
  });
});
