import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const shell = readFileSync(new URL('../OperatorShell.tsx', import.meta.url), 'utf8');

describe('QL-520 production identity clarity', () => {
  it('does not misrepresent an old responsive-layout milestone as the deployed release', () => {
    expect(shell).not.toContain('◆ Rosevear Comms Hub · QL-313</p>');
    expect(shell).toContain('data-ql520-release-clarification="layout-not-release"');
    expect(shell).toContain('QL-313 identifies the responsive layout, not the deployed release.');
  });
  it('does not claim independent deployment or private-provider proof from browser preview', () => {
    expect(shell).toContain('Confirm the actual live version and GitHub main revision in Cloudflare Deployments.');
    expect(shell).toContain('Only fabricated samples and browser-local demo records. No live integrations.');
    expect(shell).not.toContain('data-ql520-live-verified="true"');
  });
});
