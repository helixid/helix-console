// Copyright 2026 DgVerse LLP
import { describe, it, expect } from 'vitest';
import type { VCSummary } from '../../../../src/api/types';
import {
  BASE_VISA_TYPE,
  IDENTICON_SIZE,
  MRZ_LINE_LENGTH,
  agentDisplayName,
  hashString,
  identiconCells,
  mrzLines,
  passportAccessibleName,
  passportStatus,
  stampCaption,
  statusReasonText,
  toPassportAgents,
  withStanding,
  type PassportAgent,
} from '../../../../src/components/agents/passport/passportModel';
import { formatDate, shortenId } from '../../../../src/components/agents/wallet/credentialModel';
import {
  AGENT_DID,
  FUTURE,
  PAST,
  activeAgent,
  expiredAgent,
  passportAgentOf,
  revokedPassportAgentOf,
  summaryOf,
} from '../wallet/fixtures';

const NOW = Date.parse('2026-10-01T00:00:00.000Z');

const active = passportAgentOf(activeAgent);
const revoked = revokedPassportAgentOf(activeAgent);

/** A base visa for one scope, the way the API lists it: typed, and with no name. */
function visa(overrides: Partial<VCSummary> = {}): VCSummary {
  const { agentName: _name, ...unnamed } = summaryOf({ vcType: BASE_VISA_TYPE, ...overrides });
  return unnamed;
}

describe('toPassportAgents', () => {
  it('describes an agent by its active base visas', () => {
    expect(toPassportAgents([activeAgent])).toEqual([
      {
        agentDid: AGENT_DID,
        name: 'billing-agent',
        status: 'active',
        statusReason: null,
        credential: { vcId: activeAgent.vcId, scopes: ['read:orders'], issuedAt: PAST, expiresAt: FUTURE },
        delegatedFromVcId: null,
      },
    ]);
  });

  it('lists one agent per DID from its base visas, newest first, with the scopes of the active ones', () => {
    const older = visa({ vcId: 'vc:a1', scopes: ['read:orders'], issuedAt: '2026-01-01T00:00:00.000Z' });
    const newer = visa({ vcId: 'vc:a2', scopes: ['write:orders'], issuedAt: '2026-02-01T00:00:00.000Z' });
    const same = visa({ vcId: 'vc:a3', scopes: ['read:orders'], issuedAt: '2026-01-15T00:00:00.000Z' });
    const gone = visa({ vcId: 'vc:a4', scopes: ['pay:card'], status: 'revoked', issuedAt: '2026-03-01T00:00:00.000Z' });
    const other = visa({ vcId: 'vc:b1', subjectDid: 'did:web:example.test:agents:other', issuedAt: '2026-04-01T00:00:00.000Z' });
    // Not base visas: a link the agent holds, and an old credential that named it.
    const hop = summaryOf({ vcId: 'vc:hop', vcType: 'DelegationCredential', parentVcId: 'vc:parent', issuedAt: '2026-05-01T00:00:00.000Z' });
    const named = summaryOf({ vcId: 'vc:old', vcType: 'HelixAgentCredential', status: 'expired' });

    const agents = toPassportAgents([older, hop, newer, other, named, gone, same]);

    expect(agents.map((agent) => agent.agentDid)).toEqual(['did:web:example.test:agents:other', AGENT_DID]);
    const billing = agents[1]!;
    expect(billing.name).toBe('billing-agent');
    expect(billing.status).toBe('active');
    expect(billing.credential).toEqual({
      vcId: 'vc:a2',
      scopes: ['write:orders', 'read:orders'],
      issuedAt: newer.issuedAt,
      expiresAt: FUTURE,
    });
    expect(billing.delegatedFromVcId).toBe('vc:parent');
    expect(agents[0]!.name).toBeNull();
  });

  it('keeps an agent whose base visas are all revoked or expired active, with none to show', () => {
    const [agent] = toPassportAgents([visa({ status: 'revoked' }), visa({ vcId: 'vc:x', status: 'expired' })]);
    expect(agent!.status).toBe('active');
    expect(agent!.statusReason).toBeNull();
    expect(agent!.credential).toBeNull();
  });

  it('lists no agent for a DID that holds no base visa', () => {
    expect(toPassportAgents([summaryOf({ vcType: 'DelegationCredential' })])).toEqual([]);
  });

  it('counts every credential in a list without types, one agent per DID', () => {
    const agents = toPassportAgents([activeAgent, expiredAgent]);
    expect(agents).toHaveLength(1);
    expect(agents[0]!.credential?.vcId).toBe(activeAgent.vcId);
  });

  it('orders credentials with an unreadable date last', () => {
    const undated = visa({ vcId: 'vc:undated', issuedAt: 'not a date' });
    const dated = visa({ vcId: 'vc:dated' });
    expect(toPassportAgents([undated, dated])[0]!.credential?.vcId).toBe('vc:dated');
  });
});

describe('withStanding', () => {
  it('names an unnamed agent from its record, and keeps a name it already has', () => {
    const unnamed: PassportAgent = { ...active, name: null };
    expect(withStanding(unnamed, { name: 'from-record', deactivated: false }).name).toBe('from-record');
    expect(withStanding(active, { name: 'from-record', deactivated: false }).name).toBe('billing-agent');
    expect(withStanding(unnamed, { name: null, deactivated: false }).name).toBeNull();
  });

  it('revokes the agent only once its DID is deactivated', () => {
    expect(withStanding(active, { name: null, deactivated: false })).toEqual(active);
    expect(withStanding(active, { name: null, deactivated: true })).toEqual({
      ...active,
      status: 'revoked',
      statusReason: 'deactivated',
    });
  });
});

describe('passportStatus', () => {
  it('stamps an agent active until it is revoked', () => {
    expect(passportStatus(active)).toBe('active');
    expect(passportStatus(revoked)).toBe('revoked');
  });
});

describe('reasons', () => {
  it('explains a revoked agent, and nothing while it is active', () => {
    expect(statusReasonText(revoked)).toBe('It was revoked (Revoke agent): its DID is deactivated');
    expect(statusReasonText(active)).toBeUndefined();
    expect(statusReasonText({ status: 'revoked', statusReason: null })).toBeUndefined();
  });

  it('captions the stamp of a revoked agent', () => {
    expect(stampCaption(revoked)).toBe('DID deactivated');
    expect(stampCaption(active)).toBeUndefined();
    expect(stampCaption({ status: 'revoked', statusReason: null })).toBeUndefined();
  });
});

describe('names', () => {
  it('uses the agent name, or its DID cut short when it has none', () => {
    expect(agentDisplayName(active)).toBe('billing-agent');
    expect(agentDisplayName({ ...active, name: '  ' })).toBe(shortenId(AGENT_DID));
    expect(agentDisplayName({ ...active, name: null })).toBe(shortenId(AGENT_DID));
  });

  it('names a cover by agent, stamp and expiry, in the right tense', () => {
    expect(passportAccessibleName(active, NOW, 'en-US')).toBe(
      `Agent billing-agent, Active, expires ${formatDate(FUTURE, 'en-US')}`,
    );
    const lapsing: PassportAgent = { ...active, credential: { ...active.credential!, expiresAt: PAST } };
    expect(passportAccessibleName(lapsing, NOW, 'en-US')).toBe(
      `Agent billing-agent, Active, expired ${formatDate(PAST, 'en-US')}`,
    );
    expect(passportAccessibleName(revoked, NOW, 'en-US')).toBe(
      `Agent billing-agent, Revoked, expires ${formatDate(FUTURE, 'en-US')}`,
    );
  });

  it('says so when the agent has no active base visas', () => {
    expect(passportAccessibleName({ ...active, credential: null }, NOW)).toBe(
      'Agent billing-agent, Active, no active base visas',
    );
  });

  it('does not call an unreadable expiry past', () => {
    const unreadable: PassportAgent = { ...active, credential: { ...active.credential!, expiresAt: 'soon' } };
    expect(passportAccessibleName(unreadable, NOW)).toBe('Agent billing-agent, Active, expires —');
  });
});

describe('mrzLines', () => {
  it('draws two 44-character lines of capitals, digits and fillers', () => {
    const odd: PassportAgent = { ...active, name: 'Café — Bot ✈ 2' };
    const unnamed: PassportAgent = { ...active, name: null };
    for (const agent of [active, revoked, unnamed, odd, { ...active, credential: null }]) {
      const lines = mrzLines(agent);
      expect(lines).toHaveLength(2);
      for (const line of lines) {
        expect(line).toHaveLength(MRZ_LINE_LENGTH);
        expect(line).toMatch(/^[A-Z0-9<]+$/);
      }
    }
  });

  it('carries the name on the first line and the DID, credential and expiry on the second', () => {
    const agent = passportAgentOf(
      summaryOf({ vcId: 'vc:helix:dc0b4a402b28', expiresAt: '2026-09-18T07:00:55.919Z' }),
    );
    const [first, second] = mrzLines(agent);
    expect(first).toBe('AP<HELIXID<<BILLING<AGENT'.padEnd(MRZ_LINE_LENGTH, '<'));
    expect(second).toBe('BILLING<DC0B4A402B28<260918'.padEnd(MRZ_LINE_LENGTH, '<'));
  });

  it('fills in for a missing name and an unreadable expiry', () => {
    const agent: PassportAgent = {
      ...active,
      name: null,
      credential: { ...active.credential!, vcId: 'vc:helix:abc', expiresAt: 'not a date' },
    };
    const [first, second] = mrzLines(agent);
    expect(first).toBe('AP<HELIXID<<UNNAMED'.padEnd(MRZ_LINE_LENGTH, '<'));
    expect(second).toBe('BILLING<ABC<<<<<<<'.padEnd(MRZ_LINE_LENGTH, '<'));
  });

  it('cuts long values at the edge instead of wrapping', () => {
    const long: PassportAgent = {
      ...active,
      name: 'An agent with a very long name indeed, longer than any strip',
      agentDid: 'did:web:example.test:agents:4507a9ae7d6802b5aad990a167374b',
    };
    const [first, second] = mrzLines(long);
    expect(first).toBe('AP<HELIXID<<AN<AGENT<WITH<A<VERY<LONG<NAME<I');
    expect(second.startsWith('4507A9AE7D6802B5AAD9<')).toBe(true);
    expect(second).toHaveLength(MRZ_LINE_LENGTH);
  });

  it('is the same every time for the same agent', () => {
    expect(mrzLines(active)).toEqual(mrzLines({ ...active }));
  });
});

describe('the avatar pattern', () => {
  it('is fixed for a DID', () => {
    expect(hashString(AGENT_DID)).toBe(803435204);
    expect(identiconCells(AGENT_DID)).toEqual([
      [0, 0, 2, 0, 0],
      [0, 0, 0, 0, 0],
      [1, 1, 0, 1, 1],
      [2, 0, 0, 0, 2],
      [1, 2, 2, 2, 1],
    ]);
  });

  it('is a 5×5 grid that mirrors left to right', () => {
    for (let index = 0; index < 25; index += 1) {
      const cells = identiconCells(`did:web:example.test:agents:agent-${index}`);
      expect(cells).toHaveLength(IDENTICON_SIZE);
      for (const row of cells) {
        expect(row).toHaveLength(IDENTICON_SIZE);
        expect(row).toEqual([...row].reverse());
      }
    }
  });

  it('tells agents apart', () => {
    const patterns = new Set(
      Array.from({ length: 20 }, (_, index) =>
        JSON.stringify(identiconCells(`did:web:example.test:agents:agent-${index}`)),
      ),
    );
    expect(patterns.size).toBe(20);
  });

  it('is never blank', () => {
    // A seed whose fifteen shape bits all come out empty, found by search.
    const blank = 'blank-26969';
    expect(hashString(blank) & 0x7fff).toBe(0);
    const cells = identiconCells(blank);
    expect(cells.flat().filter((cell) => cell !== 0)).toEqual([2]);
    expect(cells[2]![2]).toBe(2);
  });
});
