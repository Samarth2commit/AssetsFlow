# Contributing

## Before You Open a Pull Request

Run these and make sure they pass. GitHub Actions runs the same checks.

```bash
cd server
npm run lint
npm test            # needs TEST_DATABASE_URL, see the README

cd ../client
npm run lint
npm run build
```

## Working Rules

- **Permissions belong on the server.** Hiding a button is not a permission check. Add a test for each role when you add an endpoint.
- **Never edit an existing migration.** Add a new one with `npm run db:migrate`.
- **Never commit `.env` files or secrets.** Add a blank or example entry to `.env.example` instead.
- **Keep the layers.** Routes and controllers handle HTTP, services hold the rules and database work, and validators check input with Zod.
- **Update [docs/API.md](docs/API.md)** when an endpoint changes.
- **Reuse the shared parts** in `client/src/components/ui` and the colour tokens in `client/src/index.css`. Check light mode, dark mode and a 375px wide screen.
- **Ask before adding a library**, and say why the existing ones are not enough.

## Commits

Use a short prefix and say what changed: `feat: add planned service`, `fix: stop badges being cut off`, `docs: explain the test database`. Work on a branch and merge into `main` once the checks pass.

## Reporting a Security Problem

Do not open a public issue. Contact the repository owner privately on GitHub with the steps to reproduce it.
