# Security policy

## Reporting a vulnerability

Please report suspected vulnerabilities privately through GitHub's **Report a vulnerability** (Security tab → Advisories) on this repository. Include steps to reproduce and the impact you observed. Do not access other users' data, degrade the service, or test against third-party systems.

We aim to acknowledge reports within 5 business days. There is no bug bounty.

## Scope

In scope: the control plane (site, dashboard, API), the world plane (simulated store), authentication, run isolation, evidence integrity and evaluation tampering.

Out of scope: the behaviour of customer agents (GoldenFinger does not sandbox them), denial of service by volume, and findings that require a compromised customer machine.

## Design documents

- [Threat model](docs/security/threat-model.md)
- [Privacy and retention](docs/security/privacy-and-retention.md)
- Security regression tests: `tests/integration/security.test.ts`

Passing the security tests does not prove the platform is secure. No external penetration test has been performed.
