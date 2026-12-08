// Copyright 2026 DgVerse LLP
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//    http://www.apache.org/licenses/LICENSE-2.0
//
// The console's names for what an agent holds, the same as the hosted console's:
//   - passport: the agent's DID itself;
//   - base visa: a capability attestation (CapabilityAttestationCredential), one per scope;
//   - service visa: a grant or delegation link (DelegationCredential,
//     DelegationGrantCredential) that lets the agent act at one service.
// User-facing text only: code identifiers, API fields and routes keep the plain names.

export interface CredentialLabel {
  /** As a heading or a card title. */
  label: string;
  /** More than one, as a list heading. */
  plural: string;
  /** What it is, in one plain sentence; shown as the label's tooltip. */
  info: string;
}

export const PASSPORT: CredentialLabel = {
  label: 'Passport',
  plural: 'Passports',
  info: 'The passport is the agent’s DID: the public identifier that names the agent and holds the key it signs with.',
};

export const BASE_VISA: CredentialLabel = {
  label: 'Base visa',
  plural: 'Base visas',
  info: 'A base visa is a credential Helix signs for the agent, saying it may use one scope.',
};

export const SERVICE_VISA: CredentialLabel = {
  label: 'Service visa',
  plural: 'Service visas',
  info: 'A service visa is a grant that lets the agent act at one service, given with a user’s consent or passed on by another agent.',
};
