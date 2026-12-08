// Copyright 2026 DgVerse LLP
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//    http://www.apache.org/licenses/LICENSE-2.0
//
// "Revoke agent" on the passport's identity page. An agent has no identity
// credential to revoke: revoking the agent revokes every base visa it holds
// and every visa it passed on (with every one below them), and Helix stops
// serving its DID document and card. It cannot be undone, so the button
// first asks, in place.

import { useState } from 'react';

export interface RevokeAgentControlProps {
  agentName: string;
  /** Revokes the agent; rejects with the reason when the server refuses. */
  onRevoke: () => Promise<void>;
}

export function RevokeAgentControl({ agentName, onRevoke }: RevokeAgentControlProps) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const revoke = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await onRevoke();
      setConfirming(false);
    } catch (err: unknown) {
      setProblem(err instanceof Error ? err.message : 'Revocation failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="passport-identity__revoke">
      {!confirming && (
        <>
          <button type="button" className="revoke-button" onClick={() => setConfirming(true)}>
            Revoke agent
          </button>
          <span className="field-help">Revokes the agent, its base visas and every service visa it passed on.</span>
        </>
      )}
      {confirming && (
        <div className="revoke-agent__confirm" role="group" aria-label="Confirm revoking the agent">
          <p>
            Revoke {agentName}? Every base visa it holds is revoked, and so is every service visa it passed on to
            other agents, with every one passed on below them. Helix stops serving its DID document and card,
            and signs nothing more for it. This cannot be undone.
          </p>
          <button type="button" className="revoke-button" disabled={busy} onClick={() => void revoke()}>
            {busy ? 'Revoking…' : 'Revoke agent'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setConfirming(false);
              setProblem(null);
            }}
          >
            Cancel
          </button>
        </div>
      )}
      {problem !== null && <p role="alert">{problem}</p>}
    </div>
  );
}
