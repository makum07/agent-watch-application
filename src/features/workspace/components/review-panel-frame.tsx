'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

// Below this content-area width, the panel floats over the workspace instead of
// pushing it — otherwise three columns get unusably cramped.
const OVERLAY_BELOW = 900;

const WIDTH_KEY = 'feedback-panel-width';

function readStoredWidth(): number {
  try {
    const stored = localStorage.getItem(WIDTH_KEY);
    if (stored) return Math.min(900, Math.max(200, Number(stored)));
  } catch {
    // Storage blocked: use the default.
  }
  return 288;
}

type ReviewPanelFrameProps = {
  /** The workspace content area's width, which decides between docking and floating. */
  contentWidth: number;
  children: React.ReactNode;
};

/** The resizable right-hand column the review panel sits in; its width is remembered. */
export function ReviewPanelFrame({
  contentWidth,
  children,
}: ReviewPanelFrameProps) {
  // The panel only mounts after a click, so the stored width can be read up front.
  const [feedbackWidth, setFeedbackWidth] = useState(readStoredWidth);
  const feedbackWidthRef = useRef(feedbackWidth); // kept in sync for use inside event listeners
  const resizingRef = useRef(false);
  const resizeStartXRef = useRef(0);
  const resizeStartWRef = useRef(288);

  // Keep ref in sync with state so the mouseup handler can persist the final value
  useEffect(() => {
    feedbackWidthRef.current = feedbackWidth;
  }, [feedbackWidth]);

  // Global mouse tracking for drag resize
  useEffect(() => {
    function onMove(e: MouseEvent) {
      if (!resizingRef.current) return;
      const dx = resizeStartXRef.current - e.clientX;
      const w = Math.min(900, Math.max(200, resizeStartWRef.current + dx));
      setFeedbackWidth(w);
      feedbackWidthRef.current = w;
    }
    function onUp() {
      if (!resizingRef.current) return;
      resizingRef.current = false;
      try {
        localStorage.setItem(WIDTH_KEY, String(feedbackWidthRef.current));
      } catch {
        // Storage blocked: the width just isn't remembered.
      }
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
  }, []);

  function startFeedbackResize(e: React.MouseEvent) {
    resizingRef.current = true;
    resizeStartXRef.current = e.clientX;
    resizeStartWRef.current = feedbackWidth;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    e.preventDefault();
  }

  const overlay = contentWidth > 0 && contentWidth < OVERLAY_BELOW;
  const panelW = overlay
    ? Math.min(feedbackWidth, Math.max(260, contentWidth - 48))
    : feedbackWidth;
  return (
    <div
      className={cn(
        'flex overflow-hidden',
        overlay
          ? 'absolute top-0 right-0 bottom-0 z-30 shadow-2xl shadow-black/60'
          : 'shrink-0',
      )}
      style={{ width: panelW }}
    >
      {/* Drag handle */}
      <div
        onMouseDown={startFeedbackResize}
        className="w-1 shrink-0 bg-[var(--aw-bg-3)] hover:bg-[var(--aw-blue)]/50 cursor-col-resize transition-colors"
      />
      <div className="flex-1 overflow-hidden bg-[var(--aw-bg-0)] border-l border-[var(--aw-bg-2)]">
        {children}
      </div>
    </div>
  );
}
