'use client';

export function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-[var(--aw-bg-3)] bg-[var(--aw-bg-1)] p-3 text-center">
      <div className="flex justify-center text-[var(--aw-text-2)] mb-1.5">
        {icon}
      </div>
      <div className="text-lg font-semibold text-[var(--aw-text-0)]">
        {value}
      </div>
      <div className="text-[11px] text-[var(--aw-text-2)]">{label}</div>
    </div>
  );
}
