import Image from 'next/image';
import { spaceGrotesk } from '@/lib/fonts';
import { cn } from '@/lib/utils';
import logoImg from '../../../../public/agentwatch-logo.png';

interface AuthCardProps {
  title: string;
  description: string;
  children: React.ReactNode;
  /** A line under the form, such as the link to the other auth page. */
  footer: React.ReactNode;
}

/** The centred card the sign-in and sign-up pages share. */
export function AuthCard({
  title,
  description,
  children,
  footer,
}: AuthCardProps) {
  return (
    <main className="min-h-full flex items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex items-center justify-center gap-2.5">
          <Image src={logoImg} alt="" className="h-11 w-auto" />
          <span
            className={cn(
              spaceGrotesk.className,
              'font-bold text-xl tracking-tight',
            )}
          >
            AgentWatch
          </span>
        </div>
        <div className="rounded-lg border bg-card text-card-foreground shadow-sm p-6 space-y-5">
          <div className="space-y-1.5">
            <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
          {children}
        </div>
        <p className="text-center text-sm text-muted-foreground">{footer}</p>
      </div>
    </main>
  );
}
