# Desktop Shortcuts & Binary Sync Policy

- **Always Keep Desktop Targets Updated**:
  - The user launches DualClip directly from Desktop shortcuts:
    - `DualClip.lnk` points to `bin\Release\net10.0-windows\DualClip.exe`
    - `DualClip (Dev).lnk` points to `bin\Debug\net10.0-windows\DualClip.exe`
  - Always build both configurations (`dotnet build -c Debug` and `dotnet build -c Release`) after making code or UI changes so the Desktop shortcuts immediately run the latest binaries and UI assets.
