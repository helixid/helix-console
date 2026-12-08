// Copyright 2026 DgVerse LLP
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PassportCard } from '../../../../src/components/agents/passport/PassportCard';
import type { PassportAgent } from '../../../../src/components/agents/passport/passportModel';
import { PassportStamp } from '../../../../src/components/agents/passport/passportUi';
import { formatDate, shortenId } from '../../../../src/components/agents/wallet/credentialModel';
import {
  AGENT_DID,
  FUTURE,
  activeAgent,
  passportAgentOf,
  revokedAgent,
  revokedPassportAgentOf,
  stubClipboard,
  summaryOf,
} from '../wallet/fixtures';

const NOW = Date.parse('2026-10-01T00:00:00.000Z');
const active = passportAgentOf(activeAgent);

function renderCard(agent: PassportAgent) {
  const onOpen = vi.fn();
  const view = render(<PassportCard agent={agent} now={NOW} onOpen={onOpen} />);
  return { ...view, onOpen, card: view.container.querySelector('article')! };
}

describe('PassportCard', () => {
  it('is a dark passport cover, opened by a button named for the agent, its stamp and expiry', () => {
    const { card } = renderCard(active);

    expect(card).toHaveAttribute('data-theme', 'dark');
    expect(within(card).getByText('Agent passport')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: `Agent billing-agent, Active, expires ${formatDate(FUTURE)}` }),
    ).toHaveTextContent('billing-agent');
  });

  it.each([
    ['active', 'Active', active],
    ['revoked', 'Revoked', revokedPassportAgentOf(activeAgent)],
  ] as const)('stamps an %s agent with a glyph and the word %s', (status, word, agent) => {
    const { card } = renderCard(agent);

    const ink = within(card).getByText(word);
    expect(ink.querySelector('svg')).toBeInTheDocument();
    expect(ink.closest('.passport-stamp')).toHaveClass(`passport-stamp--${status}`);
    // The cover steps back with it: muted once revoked.
    expect(card).toHaveClass(`passport-card--${status}`);
  });

  it('captions a revoked agent DID deactivated, and an active one not at all', () => {
    const { card, unmount } = renderCard(revokedPassportAgentOf(activeAgent));
    expect(card.querySelector('.passport-stamp__caption')).toHaveTextContent('DID deactivated');
    unmount();

    expect(renderCard(active).card.querySelector('.passport-stamp__caption')).not.toBeInTheDocument();
  });

  it('keeps an agent whose base visas are revoked active, with no active base visas', () => {
    const { card } = renderCard(passportAgentOf(revokedAgent));

    expect(within(card).getByText('Active').closest('.passport-stamp')).toHaveClass('passport-stamp--active');
    expect(within(card).getByRole('group', { name: 'Base visas' })).toHaveTextContent('No active base visas');
    expect(within(card).getByText('Expires').parentElement).toHaveTextContent('Expires—');
    expect(screen.getByRole('button', { name: 'Agent billing-agent, Active, no active base visas' })).toBeInTheDocument();
  });

  it('shows up to three scopes, then +N naming the rest', () => {
    const agent = passportAgentOf(summaryOf({ scopes: ['read:a', 'read:b', 'read:c', 'read:d', 'read:e'] }));
    const { card } = renderCard(agent);

    expect(within(card).getByText('read:a')).toBeInTheDocument();
    expect(within(card).getByText('read:c')).toBeInTheDocument();
    expect(within(card).queryByText('read:d')).not.toBeInTheDocument();
    expect(within(card).getByText('+2')).toHaveAttribute('title', 'read:d, read:e');
  });

  it('shows all the scopes when there are three or fewer, and says when there are none', () => {
    const { card, unmount } = renderCard(passportAgentOf(summaryOf({ scopes: ['read:a', 'read:b', 'read:c'] })));
    expect(within(card).queryByText(/^\+/)).not.toBeInTheDocument();
    unmount();

    expect(
      within(renderCard(passportAgentOf(summaryOf({ scopes: [] }))).card).getByText('No active base visas'),
    ).toBeInTheDocument();
  });

  it('shows when its newest active base visa expires, or a dash when it has no expiry', () => {
    const { card, unmount } = renderCard(active);
    expect(within(card).getByText(formatDate(FUTURE))).toHaveAttribute('datetime', FUTURE);
    unmount();

    const undated = renderCard({ ...active, credential: { ...active.credential!, expiresAt: '' } }).card;
    expect(within(undated).getByText('Expires').parentElement).toHaveTextContent('Expires—');
  });

  it('carries a Service visa badge only for an agent holding a service visa passed on by another agent', () => {
    const { card, unmount } = renderCard({ ...active, delegatedFromVcId: 'vc:helix:parent' });
    expect(within(card).getByText('Service visa')).toBeInTheDocument();
    unmount();

    expect(within(renderCard(active).card).queryByText('Service visa')).not.toBeInTheDocument();
  });

  it('hides the decorative strip and avatar from assistive tech', () => {
    const { card } = renderCard(active);

    const strip = card.querySelector('.passport-mrz')!;
    expect(strip).toHaveAttribute('aria-hidden', 'true');
    expect(strip.textContent).toMatch(/^AP<HELIXID<<BILLING<AGENT/);
    expect(card.querySelector('svg.passport-avatar')).toHaveAttribute('aria-hidden', 'true');
  });

  it('draws the same avatar for the same DID, and a different one for another', () => {
    const avatar = (agent: PassportAgent) => {
      const { card, unmount } = renderCard(agent);
      const markup = card.querySelector('svg.passport-avatar')!.innerHTML;
      unmount();
      return markup;
    };

    const first = avatar(active);
    expect(first).not.toBe('');
    expect(avatar({ ...active, name: 'renamed' })).toBe(first);
    expect(avatar({ ...active, agentDid: 'did:web:example.test:agents:other' })).not.toBe(first);
  });

  it('cuts a long DID short and keeps a short one whole', () => {
    const longDid = 'did:hedera:testnet:z6MkVeryLongIdentifier12345';
    const { unmount } = renderCard({ ...active, agentDid: longDid });
    expect(screen.getByRole('button', { name: `Copy agent DID ${longDid}` })).toHaveTextContent(shortenId(longDid));
    expect(shortenId(longDid)).toContain('…');
    unmount();

    renderCard({ ...active, agentDid: 'did:key:abc' });
    expect(screen.getByRole('button', { name: 'Copy agent DID did:key:abc' })).toHaveTextContent('did:key:abc');
  });

  it('copies the full DID without opening the passport', async () => {
    const writeText = stubClipboard();
    const { onOpen } = renderCard(active);

    await userEvent.click(screen.getByRole('button', { name: `Copy agent DID ${AGENT_DID}` }));

    expect(writeText).toHaveBeenCalledWith(AGENT_DID);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('opens on a click, and names an agent without a name by its DID', async () => {
    const unnamed: PassportAgent = { ...active, name: null };
    const { onOpen } = renderCard(unnamed);

    const open = screen.getByRole('button', { name: new RegExp(`^Agent ${shortenId(AGENT_DID)}, Active`) });
    expect(open).toHaveTextContent(shortenId(AGENT_DID));
    await userEvent.click(open);

    expect(onOpen).toHaveBeenCalledWith(unnamed, open);
  });

  it('opens from the keyboard with Enter or Space', async () => {
    const { onOpen } = renderCard(active);
    const open = screen.getByRole('button', { name: /^Agent billing-agent/ });

    await userEvent.tab();
    expect(open).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');

    expect(onOpen).toHaveBeenCalledTimes(2);
  });
});

describe('PassportStamp', () => {
  it('prints a caption under the stamp when one is given', () => {
    const { container } = render(<PassportStamp status="revoked" caption="A few words" />);

    expect(screen.getByText('Revoked')).toBeInTheDocument();
    expect(container.querySelector('.passport-stamp__caption')).toHaveTextContent('A few words');
    expect(container.querySelector('.passport-stamp')).toHaveClass('passport-stamp--card');
  });
});
