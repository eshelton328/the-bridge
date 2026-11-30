# the-bridge

The-bridge is NCC-1701's interface: a pnpm monorepo with the UI component library (`ui/`), React app (`web/`), API contract (`contract/`), shared helpers (`shared/`), and backend server (`server/`).

Planning lives in `~/ncc-1701/engine/projects/ncc-1701/`.

## Workspace

Every dependency version is pinned once in the `pnpm-workspace.yaml` catalog (`catalogMode: strict`).

- `ui/` (`@eshelton328/component-library-1701`): design tokens, Panda CSS recipes, and UI components. Edit components directly here and use them in `web/` in the same PR—no separate repo or release train.
- `web/` (`@bridge/web`): React + TanStack Router app, built with Vite.
- `shared/` (`@bridge/shared`): helpers shared by web and server.
- `contract/` (`@bridge/contract`): API schemas between server and clients.
- `server/` (`@bridge/server`): Hono backend and agent adapters.
- `e2e/`: optional local end-to-end tests.

## Verify

Run `pnpm verify` before pushing:

```bash
pnpm verify
```

It runs `codegen` (rebuilds `ui/`, `web/`, and `server/` generated files), `check:routes`, `typecheck`, `format:check`, `test:fast` (Node tests across `shared`, `contract`, `server`, and `web-node`), and `build`. CI runs those same steps in one fast job plus the PR secret scan.

Optional scripts remain available on demand when needed (`pnpm lint`, `pnpm test:unit`, `pnpm test:stories`, `pnpm fidelity`, `pnpm test:e2e`), and are not blocking PR gates.

## Rules

- Build vertical slices: ship working backend + live UI together in one PR rather than splitting into fixture-first or 4-PR stacks.
- Keep `pnpm verify` green; never disable type safety with `any`, `@ts-ignore`, or `@ts-expect-error`.
- Generated files end in `.gen.ts`. Never edit one; run `pnpm gen:routes` or `pnpm codegen`.
- Never commit secrets or personal values; `.gitleaks.toml` and the `secrets` CI job scan every PR.
