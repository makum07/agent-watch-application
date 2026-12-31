'use client';

import { AccountMenu } from '@/features/auth/components/account-menu';
import {
  SessionBrowser,
  type SessionBrowserProps,
} from '@/features/sessions/components/session-browser';
import { SourcePathsSettings } from '@/features/sources/components/source-paths-settings';
import { SourceSwitcher } from '@/features/sources/components/source-switcher';

type HomeClientProps = Omit<
  SessionBrowserProps,
  'navbarRight' | 'renderSourceSettings'
> & { sourceId: string };

/** The home page: the session browser, with the data source controls plugged in. */
export function HomeClient({ sourceId, ...props }: HomeClientProps) {
  return (
    <SessionBrowser
      {...props}
      navbarRight={
        <>
          <SourceSwitcher initialSourceId={sourceId} />
          <AccountMenu />
        </>
      }
      renderSourceSettings={(close) => <SourcePathsSettings onClose={close} />}
    />
  );
}
