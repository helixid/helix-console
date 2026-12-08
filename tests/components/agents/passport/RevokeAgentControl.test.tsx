// Copyright 2026 DgVerse LLP
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RevokeAgentControl } from '../../../../src/components/agents/passport/RevokeAgentControl';

/** A promise the test settles by hand, to hold a request open. */
function deferred() {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderControl(onRevoke: () => Promise<void>) {
  render(<RevokeAgentControl agentName="billing-agent" onRevoke={onRevoke} />);
}

const confirmGroup = () => screen.getByRole('group', { name: 'Confirm revoking the agent' });

describe('RevokeAgentControl', () => {
  it('offers Revoke agent and says what it does, without revoking yet', () => {
    const onRevoke = vi.fn().mockResolvedValue(undefined);
    renderControl(onRevoke);

    expect(screen.getByRole('button', { name: 'Revoke agent' })).toBeInTheDocument();
    expect(screen.getByText('Revokes the agent, its base visas and every service visa it passed on.')).toBeInTheDocument();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(onRevoke).not.toHaveBeenCalled();
  });

  it('asks in place, says it cannot be undone, and steps back on Cancel', async () => {
    const onRevoke = vi.fn().mockResolvedValue(undefined);
    renderControl(onRevoke);

    await userEvent.click(screen.getByRole('button', { name: 'Revoke agent' }));
    expect(confirmGroup()).toHaveTextContent('Revoke billing-agent?');
    expect(confirmGroup()).toHaveTextContent('Helix stops serving its DID document and card');
    expect(confirmGroup()).toHaveTextContent('This cannot be undone.');

    await userEvent.click(within(confirmGroup()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(onRevoke).not.toHaveBeenCalled();
  });

  it('holds the buttons while revoking, and closes the question once it is done', async () => {
    const revocation = deferred();
    const onRevoke = vi.fn(() => revocation.promise);
    renderControl(onRevoke);

    await userEvent.click(screen.getByRole('button', { name: 'Revoke agent' }));
    await userEvent.click(within(confirmGroup()).getByRole('button', { name: 'Revoke agent' }));

    expect(onRevoke).toHaveBeenCalledTimes(1);
    expect(within(confirmGroup()).getByRole('button', { name: 'Revoking…' })).toBeDisabled();
    expect(within(confirmGroup()).getByRole('button', { name: 'Cancel' })).toBeDisabled();

    revocation.resolve();

    expect(await screen.findByRole('button', { name: 'Revoke agent' })).toBeEnabled();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says why when the server refuses, keeps asking, and clears the reason on Cancel', async () => {
    renderControl(vi.fn().mockRejectedValue(new Error('Agent not found')));

    await userEvent.click(screen.getByRole('button', { name: 'Revoke agent' }));
    await userEvent.click(within(confirmGroup()).getByRole('button', { name: 'Revoke agent' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Agent not found');
    expect(within(confirmGroup()).getByRole('button', { name: 'Revoke agent' })).toBeEnabled();

    await userEvent.click(within(confirmGroup()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('falls back to a generic reason for a refusal that is not an Error', async () => {
    renderControl(vi.fn().mockRejectedValue('boom'));

    await userEvent.click(screen.getByRole('button', { name: 'Revoke agent' }));
    await userEvent.click(within(confirmGroup()).getByRole('button', { name: 'Revoke agent' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Revocation failed');
  });
});
