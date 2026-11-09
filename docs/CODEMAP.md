# Workspace Codemap & Subsystem Architecture

## 1. Directory Structure
```
DualClip/
├── docs/                     # Workspace governance & project documentation
│   ├── RULES.md              # Binding workspace rules & communication standards
│   ├── CODEMAP.md            # Directory layout & subsystem map
│   ├── STATE.md              # Active task tracking & whiteboard
│   ├── QUEUE.md              # Task batching inbox
│   ├── DECISIONS.md          # Architectural Decision Records (ADR)
│   ├── ARCHITECTURE.md       # Main architecture reference
│   ├── USER_GUIDE.md         # Main user guide
│   ├── wiki/                 # Technical subsystem guides
│   ├── knowledge/            # Feature status + policy notes
│   └── plans/                # Ideas and backlog
├── prototypes/               # UI Prototyping Sandbox (gitignored)
│   ├── sandbox/              # Tier 3 burner/throwaway sketches
│   └── preview-*.html        # Tier 2 mockups (not shipped)
├── sandbox_app/              # Isolated backend testing & experiment laboratory
└── backup/                   # Historical reference codebase (READ-ONLY)
```

## 2. Subsystem Overview
- **Documentation & Protocols**: `docs/`
- **UI Prototyping**: `prototypes/`
- **Backend Sandbox**: `sandbox_app/`
- **Reference Codebase**: `backup/`
