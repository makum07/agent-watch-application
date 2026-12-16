# Read Claude Code's own records as the source of truth

AgentWatch instruments nothing. It reads the JSONL conversations Claude Code already writes under a `.claude` folder and derives sessions, agents, artifacts and timelines from them. This needs no setup and always shows what actually happened in a run, even after a skill is edited later. The cost is a tie to Claude Code's undocumented file layout: when that format changes, the parser in `src/lib/parser/` has to follow.
