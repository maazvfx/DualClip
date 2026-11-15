# DualClip — System State & Active Dashboard

> **Rule**: Keep under 40 lines. Real architectural reference and UX contracts live in [`docs/wiki/INDEX.md`](wiki/INDEX.md). Minor edits stay in Git commits.

---

## 1. Active Focus & Working Status
- **Current Status**: Core audit closed with no open items (2026-11-15).
- **Verification Baseline**:
  - .NET XUnit backend suites: **326/326 passing**.
  - Node.js invariant harnesses: **11/11 suites passing**.
  - Builds: Debug clean with 0 warnings, 0 errors. Release compiles clean, but the
    `DualClip.exe` copy fails while the app is running (see `docs/core-audit.md` B-1).
  - Active execution: `DualClip.exe` running Release build.
- **Primary Source of Truth**: `docs/wiki/INDEX.md`, `docs/ARCHITECTURE.md`, `docs/USER_GUIDE.md`

---

## 2. Future Backlog (v1.1+)
- [ ] Preview Dialog Full-Size / Maximize Mode toggle.
- [ ] System Tray Settings Menu Direct Access.
- [ ] In-App Feedback & Diagnostics Package Export.
- [ ] Cloud & Local LAN multi-device sync (see `docs/plans/IDEAS.md`).

---

## 3. Milestones
- **2026-11-15 | Core Audit Closed**: All tracked issues fixed and re-checked against the
  live code; zoom now survives layout switches, the titlebar is brand-free with three
  icons on each side, and the full suite is green (326/326, 11/11 harnesses).
- **2026-11-15 | DB Lock & Integrity Hardening**: Single `_gate` for all DB + backup
  operations (removed `_backupGate`), deep self-healing startup repair (orphan rows,
  missing-image clips, orphan files, FTS reconciliation), and logged failures.
- **2026-10-10 | Dead-Code Cleanup & Stability Hardening**: Successfully completed Phase 0 disk/git compression, Phase 1 dead code pruning, Phase 2-3 bridge fixes, search index completion, and window resize handle fix. All 280 tests verified passing.
- **2026-10-09 | v1.0.0 Release**: Sanitized repository into dual-repo architecture (Curated public release on `DualClip`, private developer vault on `DualClip-Dev`). Single-file portable package and installer built.
