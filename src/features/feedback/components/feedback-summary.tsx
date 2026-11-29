'use client';

import { useEffect, useRef, useState } from 'react';
import {
  X,
  Trash2,
  ChevronDown,
  ChevronRight,
  Pencil,
  Check,
} from 'lucide-react';
import { useSessionStore } from '@/store/session-store';
import { FEEDBACK_CATEGORIES, type FeedbackCategory } from '@/types/feedback';
import { getAgentDisplay, resolveAgentById } from '@/lib/agent-display';
import { cn } from '@/lib/utils';
import { useUpdateFeedback } from '../api/update-feedback';
import { useDeleteFeedback } from '../api/delete-feedback';
import { useImprovementRunStore } from '../stores/improvement-run-store';
import type { FeedbackItem } from '@/types/feedback';

type FeedbackSummaryProps = {
  sessionId: string;
  items: FeedbackItem[];
};

/** The Feedback tab's body: totals, top categories, and each agent's items, editable in place. */
export function FeedbackSummary({ sessionId, items }: FeedbackSummaryProps) {
  const agentMap = useSessionStore((s) => s.agentMap);
  const setError = useImprovementRunStore((s) => s.setError);
  const showError = { onError: (err: Error) => setError(err.message) };
  const updateFeedback = useUpdateFeedback({ mutationConfig: showError });
  const deleteFeedback = useDeleteFeedback({ mutationConfig: showError });
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  // Inline edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editCategory, setEditCategory] = useState<FeedbackCategory>('other');
  const [showEditCatMenu, setShowEditCatMenu] = useState(false);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editingId) editTextareaRef.current?.focus();
  }, [editingId]);

  // Group feedback items by agent
  const byAgent = new Map<string, typeof items>();
  for (const item of items) {
    if (!byAgent.has(item.agentId)) byAgent.set(item.agentId, []);
    byAgent.get(item.agentId)!.push(item);
  }
  const catCounts = new Map<string, number>();
  for (const item of items)
    catCounts.set(item.category, (catCounts.get(item.category) ?? 0) + 1);
  const topCats = Array.from(catCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  function startEdit(id: string, text: string, cat: FeedbackCategory) {
    setEditingId(id);
    setEditText(text);
    setEditCategory(cat);
    setShowEditCatMenu(false);
  }
  function cancelEdit() {
    setEditingId(null);
    setShowEditCatMenu(false);
  }
  function saveEdit(id: string) {
    if (!editText.trim()) return;
    updateFeedback.mutate({
      sessionId,
      itemId: id,
      updates: { text: editText.trim(), category: editCategory },
    });
    setEditingId(null);
  }

  return (
    <div className="p-3 space-y-4">
      {/* Stats */}
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-[var(--aw-bg-1)] border border-[var(--aw-bg-2)] rounded p-2.5">
          <div className="text-lg font-bold text-[var(--aw-text-0)]">
            {items.length}
          </div>
          <div className="text-[11px] text-[var(--aw-text-2)]">Total items</div>
        </div>
        <div className="bg-[var(--aw-bg-1)] border border-[var(--aw-bg-2)] rounded p-2.5">
          <div className="text-lg font-bold text-[var(--aw-text-0)]">
            {byAgent.size}
          </div>
          <div className="text-[11px] text-[var(--aw-text-2)]">
            Agents reviewed
          </div>
        </div>
      </div>

      {topCats.length > 0 && (
        <div className="bg-[var(--aw-bg-1)] border border-[var(--aw-bg-2)] rounded divide-y divide-[var(--aw-bg-2)]">
          <div className="text-[11px] font-medium text-[var(--aw-text-2)] uppercase tracking-wide px-2.5 pt-2 pb-1.5">
            By Category
          </div>
          {topCats.map(([cat, count]) => {
            const meta = FEEDBACK_CATEGORIES.find((c) => c.value === cat);
            return (
              <div key={cat} className="flex items-center gap-2 px-2.5 py-1.5">
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: meta?.color ?? 'var(--aw-text-2)',
                  }}
                />
                <span className="text-[11px] text-[var(--aw-text-1)] flex-1 truncate">
                  {meta?.label ?? cat}
                </span>
                <span className="text-[11px] text-[var(--aw-text-2)] tabular-nums shrink-0">
                  {count}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* By agent with inline edit */}
      <div className="space-y-2">
        <div className="text-[11px] font-medium text-[var(--aw-text-2)] uppercase tracking-wide">
          By Agent
        </div>
        {Array.from(byAgent.entries()).map(([agentId, agentItems]) => {
          const agent = resolveAgentById(agentMap, agentId);
          const { name } = agent
            ? getAgentDisplay(agent)
            : {
                name: agentItems[0]?.agentName || agentId.slice(0, 8),
              };
          const isOpen = !collapsed.has(agentId);
          return (
            <div
              key={agentId}
              className="bg-[var(--aw-bg-1)] border border-[var(--aw-bg-2)] rounded overflow-hidden"
            >
              <button
                onClick={() =>
                  setCollapsed((s) => {
                    const n = new Set(s);
                    n.has(agentId) ? n.delete(agentId) : n.add(agentId);
                    return n;
                  })
                }
                className="w-full flex items-center gap-2 px-3 py-2 hover:bg-[var(--aw-bg-2)] transition-colors text-left"
              >
                {isOpen ? (
                  <ChevronDown className="h-3 w-3 text-[var(--aw-text-2)] shrink-0" />
                ) : (
                  <ChevronRight className="h-3 w-3 text-[var(--aw-text-2)] shrink-0" />
                )}
                <span className="text-xs font-medium text-[var(--aw-text-0)] flex-1 truncate">
                  {name}
                </span>
                <span className="text-[10px] text-[var(--aw-text-2)] shrink-0">
                  {agentItems.length}
                </span>
              </button>

              {isOpen && (
                <div className="border-t border-[var(--aw-bg-2)] divide-y divide-[var(--aw-bg-2)]">
                  {agentItems.map((item) => {
                    const cat = FEEDBACK_CATEGORIES.find(
                      (c) => c.value === item.category,
                    );
                    const isEditing = editingId === item.id;

                    if (isEditing) {
                      const ec = FEEDBACK_CATEGORIES.find(
                        (c) => c.value === editCategory,
                      )!;
                      return (
                        <div
                          key={item.id}
                          className="px-3 py-2 space-y-1.5 bg-[var(--aw-bg-0)]/60"
                        >
                          <div className="relative">
                            <button
                              onClick={() => setShowEditCatMenu((v) => !v)}
                              className="w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-[var(--aw-bg-2)] border border-[var(--aw-bg-3)] text-[10px]"
                            >
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{
                                    backgroundColor: ec.color,
                                  }}
                                />
                                <span style={{ color: ec.color }}>
                                  {ec.label}
                                </span>
                              </div>
                              <ChevronDown className="h-2.5 w-2.5 text-[var(--aw-text-2)]" />
                            </button>
                            {showEditCatMenu && (
                              <div className="absolute top-full left-0 right-0 z-20 mt-0.5 bg-[var(--aw-bg-1)] border border-[var(--aw-bg-3)] rounded shadow-xl overflow-hidden">
                                {FEEDBACK_CATEGORIES.map((c) => (
                                  <button
                                    key={c.value}
                                    onClick={() => {
                                      setEditCategory(c.value);
                                      setShowEditCatMenu(false);
                                    }}
                                    className={cn(
                                      'w-full flex items-center gap-1.5 px-2 py-1 text-[10px] hover:bg-[var(--aw-bg-2)] text-left',
                                      editCategory === c.value &&
                                        'bg-[var(--aw-bg-2)]',
                                    )}
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full"
                                      style={{
                                        backgroundColor: c.color,
                                      }}
                                    />
                                    <span style={{ color: c.color }}>
                                      {c.label}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <textarea
                            ref={editTextareaRef}
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            rows={2}
                            className="w-full px-2 py-1 rounded bg-[var(--aw-bg-2)] border border-[var(--aw-bg-3)] text-[11px] text-[var(--aw-text-0)] focus:outline-none focus:border-[var(--aw-blue)]/50 resize-none"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey))
                                saveEdit(item.id);
                              if (e.key === 'Escape') cancelEdit();
                            }}
                          />
                          <div className="flex gap-1">
                            <button
                              onClick={() => saveEdit(item.id)}
                              disabled={!editText.trim()}
                              className="flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--aw-green-3)] hover:bg-[var(--aw-green-2)] disabled:opacity-40 text-white text-[10px] transition-colors"
                            >
                              <Check className="h-2.5 w-2.5" /> Save
                            </button>
                            <button
                              onClick={cancelEdit}
                              className="flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--aw-bg-3)] text-[var(--aw-text-2)] hover:text-[var(--aw-text-0)] text-[10px] transition-colors"
                            >
                              <X className="h-2.5 w-2.5" /> Cancel
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={item.id}
                        className="group flex items-start gap-2 px-3 py-2"
                      >
                        <div className="flex-1 min-w-0">
                          <span
                            className="inline-block text-[9px] px-1 py-0.5 rounded font-medium mb-1"
                            style={{
                              color: cat?.color ?? 'var(--aw-text-2)',
                              backgroundColor: `${cat?.color ?? 'var(--aw-text-2)'}18`,
                            }}
                          >
                            {cat?.label ?? item.category}
                          </span>
                          <p className="text-[11px] text-[var(--aw-text-1)] leading-relaxed">
                            {item.text}
                          </p>
                        </div>
                        <div className="flex gap-0.5 shrink-0 mt-0.5">
                          <button
                            onClick={() =>
                              startEdit(
                                item.id,
                                item.text,
                                item.category as FeedbackCategory,
                              )
                            }
                            className="p-1 rounded text-[var(--aw-text-3)] hover:text-[var(--aw-blue)] hover:bg-[var(--aw-blue)]/10 transition-colors"
                            title="Edit"
                          >
                            <Pencil className="h-2.5 w-2.5" />
                          </button>
                          <button
                            onClick={() =>
                              deleteFeedback.mutate({
                                sessionId,
                                itemId: item.id,
                              })
                            }
                            className="p-1 rounded text-[var(--aw-text-3)] hover:text-[var(--aw-red-bright)] hover:bg-[var(--aw-red-bright)]/10 transition-colors"
                            title="Delete"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
