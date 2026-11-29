// Lightweight markdown and code rendering for artifact previews, without the full MarkdownRenderer.

export function InlineMarkdown({ content }: { content: string }) {
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.startsWith('# ')) {
      elements.push(
        <h1
          key={i}
          className="text-[18px] font-bold text-[var(--aw-text-0)] mt-4 mb-3 pb-2 border-b border-[var(--aw-bg-2)]"
        >
          {renderInline(line.slice(2))}
        </h1>,
      );
      i++;
      continue;
    }
    if (line.startsWith('## ')) {
      elements.push(
        <h2
          key={i}
          className="text-[15px] font-semibold text-[var(--aw-text-0)] mt-4 mb-2 pb-1 border-b border-[var(--aw-bg-2)]"
        >
          {renderInline(line.slice(3))}
        </h2>,
      );
      i++;
      continue;
    }
    if (line.startsWith('### ')) {
      elements.push(
        <h3
          key={i}
          className="text-[13px] font-semibold text-[var(--aw-text-0)] mt-3 mb-1"
        >
          {renderInline(line.slice(4))}
        </h3>,
      );
      i++;
      continue;
    }
    if (line.startsWith('```')) {
      const codeStart = i;
      const codeLang = line.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      elements.push(
        <div
          key={`code-${codeStart}`}
          className="my-2 rounded border border-[var(--aw-bg-3)] overflow-hidden"
        >
          {codeLang && (
            <div className="px-3 py-1 bg-[var(--aw-bg-1)] text-[10px] font-mono text-[var(--aw-text-2)] border-b border-[var(--aw-bg-3)]">
              {codeLang}
            </div>
          )}
          <pre className="p-3 text-[12px] font-mono text-[var(--aw-text-1)] overflow-x-auto bg-[var(--aw-bg-1)] whitespace-pre-wrap">
            {codeLines.join('\n')}
          </pre>
        </div>,
      );
      continue;
    }
    if (line.startsWith('> ')) {
      elements.push(
        <blockquote
          key={i}
          className="my-2 pl-3 border-l-2 border-[var(--aw-blue)]/40 text-[var(--aw-text-2)] italic text-[13px]"
        >
          {renderInline(line.slice(2))}
        </blockquote>,
      );
      i++;
      continue;
    }
    if (/^[-*+] /.test(line)) {
      const listStart = i;
      const items: string[] = [];
      while (i < lines.length && /^[-*+] /.test(lines[i])) {
        items.push(lines[i].replace(/^[-*+] /, ''));
        i++;
      }
      elements.push(
        <ul key={`ul-${listStart}`} className="my-2 space-y-1 pl-1">
          {items.map((item, j) => (
            <li
              key={j}
              className="flex items-start gap-2 text-[13px] text-[var(--aw-text-1)] leading-5"
            >
              <span className="mt-2 w-1 h-1 rounded-full bg-[var(--aw-text-4)] shrink-0" />
              <span>{renderInline(item)}</span>
            </li>
          ))}
        </ul>,
      );
      continue;
    }
    if (/^\d+\. /.test(line)) {
      const listStart = i;
      const items: string[] = [];
      while (i < lines.length && /^\d+\. /.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\. /, ''));
        i++;
      }
      elements.push(
        <ol key={`ol-${listStart}`} className="my-2 space-y-1 pl-1">
          {items.map((item, j) => (
            <li
              key={j}
              className="flex items-start gap-2 text-[13px] text-[var(--aw-text-1)] leading-5"
            >
              <span className="text-[var(--aw-text-4)] font-mono text-[11px] shrink-0 mt-0.5">
                {j + 1}.
              </span>
              <span>{renderInline(item)}</span>
            </li>
          ))}
        </ol>,
      );
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      elements.push(<hr key={i} className="my-3 border-[var(--aw-bg-2)]" />);
      i++;
      continue;
    }
    if (line.trim() === '') {
      elements.push(<div key={i} className="h-2" />);
      i++;
      continue;
    }

    elements.push(
      <p key={i} className="text-[13px] text-[var(--aw-text-1)] leading-6 mb-2">
        {renderInline(line)}
      </p>,
    );
    i++;
  }

  return <div className="px-5 py-4">{elements}</div>;
}

function renderInline(text: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**'))
      parts.push(
        <strong key={m.index} className="font-semibold text-[var(--aw-text-0)]">
          {t.slice(2, -2)}
        </strong>,
      );
    else if (t.startsWith('*'))
      parts.push(
        <em key={m.index} className="italic">
          {t.slice(1, -1)}
        </em>,
      );
    else if (t.startsWith('`'))
      parts.push(
        <code
          key={m.index}
          className="text-[12px] font-mono px-1 py-0.5 rounded bg-[var(--aw-bg-1)] text-[var(--aw-orange)] border border-[var(--aw-bg-3)]"
        >
          {t.slice(1, -1)}
        </code>,
      );
    last = m.index + t.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts.length === 1 ? parts[0] : <>{parts}</>;
}

// ─── Inline Code viewer ──────────────────────────────────────────────────────

export function InlineCode({ lines }: { lines: string[] }) {
  return (
    <div className="flex text-[12px] font-mono leading-5">
      <div
        className="select-none text-right px-3 py-3 text-[var(--aw-text-4)] border-r border-[var(--aw-bg-2)] bg-black/30 shrink-0"
        style={{ minWidth: '40px' }}
      >
        {lines.map((_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      <pre className="px-4 py-3 text-[var(--aw-text-1)] flex-1 whitespace-pre-wrap break-words overflow-x-auto leading-5">
        {lines.join('\n')}
      </pre>
    </div>
  );
}
