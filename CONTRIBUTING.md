# Contributing to LogSleuth

Thanks for helping improve a local-first analysis tool.

## Setup

```bash
npm install
npm run dev
npm run typecheck
npm test
```

Use Node.js 20 or newer. Run the full checks before you open a pull request.

## What fits the project

- Keep processing local. Do not add network calls, telemetry or cloud analysis of imported logs.
- Keep the analyst in control. New leads must show their rule, rationale, limits and exact evidence.
- Treat every imported value as untrusted. Render it as text, escape it in exports, never execute it.
- Do not add offensive features, scanning, credential collection, stealth, persistence, or actions
  against real targets.
- Keep the UI fast for large datasets and useful in empty, loading, error and rejected-row states.
- Use the existing stack: Vite, React, TypeScript and Vitest. Avoid new dependencies unless they are
  clearly needed.

## Adding or changing a rule

1. Add the rule ID and metadata to `src/lib/detect.ts` and `src/lib/types.ts`.
2. Keep evidence deterministic and limited to imported event IDs.
3. State what the rule can and cannot conclude. Add its limits to the README table and settings dialog.
4. Add tests for the positive case, the boundary, and a case where the rule must not fire.
5. Make sure each lead remains a hypothesis in the UI and exports.

## Tests

Parsing tests belong in `src/lib/__tests__/parse.test.ts`, rule and evidence tests in
`detect.test.ts`, filters in `filter.test.ts`, and exports in `report.test.ts`.

Test data must be synthetic. Do not commit real customer logs, credentials or personal data.

## Style

- TypeScript strict mode; no unused code.
- Small components, shared logic in `src/lib`.
- Plain CSS in `src/styles.css`; follow the existing class naming.
- Short, active UI text. Do not overclaim detection coverage.

## Pull requests

Describe the user problem, the change, and what you ran. Include a screenshot for visible UI changes.
Changes to safety, privacy or rule wording need clear justification.
