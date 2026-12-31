// Every page route in one place, so links are built the same way everywhere.

export const paths = {
  home: {
    getHref: (project?: string) =>
      project ? `/?project=${encodeURIComponent(project)}` : '/',
  },
  skills: {
    getHref: () => '/skills',
  },
  skill: {
    getHref: (skillId: string) => `/skills/${skillId}`,
  },
  alerts: {
    getHref: () => '/alerts',
  },
  sessionWorkspace: {
    getHref: (sessionId: string) => `/session/${sessionId}/workspace`,
  },
  sessionCompare: {
    getHref: () => '/session/compare',
  },
  /** `next` is where to go after signing in; omitted when it is Home. */
  signIn: {
    getHref: (next?: string) =>
      next && next !== '/'
        ? `/sign-in?next=${encodeURIComponent(next)}`
        : '/sign-in',
  },
  signUp: {
    getHref: (next?: string) =>
      next && next !== '/'
        ? `/sign-up?next=${encodeURIComponent(next)}`
        : '/sign-up',
  },
} as const;
