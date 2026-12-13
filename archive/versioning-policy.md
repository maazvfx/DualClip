# Release Versioning Policy

- **Forward Version Bumping**:
  - Starting after `v1.0.0`, all future releases and packages must bump the version number upward (e.g., `v1.0.1` for hotfixes/patches, `v1.1.0` for feature updates).
  - Never overwrite or reuse existing version tags (`v1.0.0`) for new release binaries.
  - Always update the version across `DualClip.csproj`, `installer/DualClip.iss`, and `scripts/publish-release.ps1` in sync.
