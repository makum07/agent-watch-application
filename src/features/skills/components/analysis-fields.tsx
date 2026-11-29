'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { InfoTooltip } from '@/components/shared/cycle-section';
import { cn } from '@/lib/utils';

// Shared label-over-value block used by both cards' expanded detail — a
// small uppercase caption keeps each field scannable instead of running
// label and prose together on one line.
export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="text-[9px] font-semibold uppercase tracking-wider text-[var(--aw-text-3)] mb-1">
        {label}
      </div>
      <div className="text-[11px] text-[var(--aw-text-1)] leading-relaxed">
        {children}
      </div>
    </div>
  );
}

export function CopyButton({
  text,
  label = 'Copy',
}: {
  text: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable (permissions, insecure context) — nothing to fall back to
    }
  };

  return (
    <button
      onClick={handleCopy}
      className="flex items-center gap-1 text-[10px] text-[var(--aw-text-3)] hover:text-[var(--aw-text-0)] transition-colors shrink-0"
    >
      {copied ? (
        <Check className="h-3 w-3 text-[var(--aw-green)]" />
      ) : (
        <Copy className="h-3 w-3" />
      )}
      {copied ? 'Copied' : label}
    </button>
  );
}

const CALLOUT_TONES: Record<'green' | 'purple', string> = {
  green: 'var(--aw-green)',
  purple: 'var(--aw-purple-light)',
};

export function CalloutField({
  label,
  children,
  tone = 'green',
  icon,
  size = 'sm',
  tooltip,
}: {
  label: string;
  children: React.ReactNode;
  tone?: 'green' | 'purple';
  icon?: React.ReactNode;
  size?: 'sm' | 'base';
  tooltip?: string;
}) {
  const color = CALLOUT_TONES[tone];
  return (
    <div
      className="rounded-lg border p-3.5"
      style={{ borderColor: `${color}40`, background: `${color}0d` }}
    >
      <div
        className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider mb-2"
        style={{ color }}
      >
        {icon}
        {label}
        {tooltip && <InfoTooltip text={tooltip} />}
      </div>
      <div
        className={cn(
          size === 'base' ? 'text-[13px]' : 'text-[11px]',
          'text-[var(--aw-text-1)] leading-relaxed',
        )}
      >
        {children}
      </div>
    </div>
  );
}
