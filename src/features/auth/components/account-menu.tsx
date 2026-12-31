'use client';

import { LogOut, UserRound } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { paths } from '@/config/paths';
import { useCurrentUser } from '../api/get-current-user';
import { useSignOut } from '../api/sign-out';

/** Who is signed in, with Sign out; sits at the right of the top bar. */
export function AccountMenu() {
  const router = useRouter();
  const { data: user } = useCurrentUser();
  const signOut = useSignOut({
    mutationConfig: {
      onSuccess: () => {
        router.replace(paths.signIn.getHref());
        router.refresh();
      },
    },
  });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account"
        title={user ? `${user.name} (${user.email})` : 'Account'}
        className="flex items-center justify-center w-9 h-9 rounded-md text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)] hover:bg-[var(--aw-bg-2)] transition-colors"
      >
        <UserRound className="h-5 w-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="text-sm font-medium truncate">
            {user?.name ?? 'Loading…'}
          </div>
          {user && (
            <div className="text-xs text-muted-foreground truncate">
              {user.email}
            </div>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={signOut.isPending}
          onSelect={() => signOut.mutate(undefined)}
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
