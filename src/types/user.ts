/**
 * A person signed in to AgentWatch (see "User" in GLOSSARY.md). This is all
 * the app knows about them; how they signed in stays in src/lib/auth.
 */
export interface User {
  id: string;
  email: string;
  name: string;
}
