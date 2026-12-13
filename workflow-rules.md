# Workflow & Reporting Rules

- **Strict English Only**: Always respond in English, regardless of the language used in prompts.
- **No Raw Log Dumps**: Never paste huge compiler or terminal outputs in chat. Summarize the outcome in 1 clean line.
- **Clarify Instead of Guessing**: If anything is unclear, ask directly with 2–3 simple options instead of assuming.
- **Prompt Generation Delivery**:
  - When asked to create or generate a prompt for another agent, never dump the full prompt text into the chat.
  - Always write the prompt directly into `docs/prompt.md` and notify the user with a 1-line confirmation.
- **Structured Handoff**: Keep completion messages clean:
  - **What changed**: 1–2 simple bullet points.
  - **Verification**: Clean build / test confirmation.
  - **Next step**: Ready for your next command.
- **External Agent / Reviewer Report Protocol**:
  - When the user pastes reports or feedback from peer agents (OpenCode, Freebuff, Web AI), never apply changes blindly.
  - First verify claims against the live code, state whether each point is valid or false, provide a short 1–2 line assessment with your recommendation, and wait/proceed cleanly.
