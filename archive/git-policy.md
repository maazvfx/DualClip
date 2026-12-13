# Git & Repo Push Policy

## Autonomous Git Management

- **Zero Manual Git for the User**:
  - The AI manages Git automatically in the background (local commits only; never `git push` unless explicitly asked).
  - The user does not need to touch Git—the AI handles all snapshots, diffs, and restores.
- **Milestone & Task Snapshots**:
  - Auto-commit at the end of each completed task, batch, or prototype iteration once verified.
  - Avoid noisy micro-commits on every single-line edit; batch logical changes cleanly.
- **Destructive Action Protection**:
  - Never run destructive commands (`git reset --hard` or `git checkout --`) without explicit user permission.
  - Always prefer forward fixes over discarding working state.

## Dual-Repo Push Policy

- **Development Vault (`dev` / `DualClip-Dev`)**:
  - Push daily work and intermediate milestones directly to master:
    `git push dev master`
- **Official Public Repo (`origin` / `DualClip`)**:
  - Sanitize public docs on `official-clean` (preserve `ARCHITECTURE.md`, `FULL_TEST_REPORT.md`, `USER_GUIDE.md`).
  - Push directly to official master without requiring a web PR:
    `git push origin official-clean:master --force-with-lease`
