export const markdown = `# Customer launch brief

A shared plan for welcoming our first customers into the workspace.

## Pilot readiness

| Milestone | Ready when |
| --- | --- |
| Confirm pilot teams | Each workspace has a named owner and a first workflow to try. |
| Prepare onboarding | The welcome email and setup guide are ready to share. |
| Run the kickoff | Every team has completed setup and knows where to ask for help. |
| Review pilot feedback | Open issues have owners before the next group joins. |

## Pilot capacity

[Pilot capacity planner](./pilot-capacity.html)

## Pilot handoff

\`\`\`mermaid
sequenceDiagram
  participant Agent
  participant Owner
  participant Support
  Agent->>Owner: Share draft
  Owner->>Owner: Review draft
  Owner-->>Agent: Confirm teams
  Agent->>Support: Book kickoff
  Support-->>Owner: Share kickoff details
\`\`\`

## Overview

We’ll start with a small group of design partners and help each team set up its first agent. What we learn in that first week will shape the broader rollout.

> **Launch goal** · Each pilot team completes one real workflow in its first week.

## This week

- [x] Confirm the pilot teams
- [ ] Prepare the welcome email
- [ ] Schedule a feedback call

See the [launch checklist](https://example.com/launch).
`
