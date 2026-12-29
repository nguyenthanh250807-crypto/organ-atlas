import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  GripHorizontal,
  Move,
  PanelBottom,
  PanelRight,
  RotateCcw,
  X,
} from 'lucide-react';
import type { QuizDockMode } from '../types/anatomy';
import {
  FLOAT_MIN_H,
  FLOAT_MIN_W,
  clampFloatRect,
  type FloatRect,
} from '../hooks/useQuizPanelLayout';

interface QuizPanelShellProps {
  dockMode: QuizDockMode;
  effectiveDockMode: QuizDockMode;
  collapsed: boolean;
  sideWidth: number;
  bottomHeight: number;
  floatRect: FloatRect;
  containerRef: React.RefObject<HTMLElement | null>;
  title: string;
  compactSummary: string;
  onChangeDockMode: (mode: QuizDockMode) => void;
  onToggleCollapsed: () => void;
  onResizeSide: (w: number) => void;
  onResizeBottom: (h: number, viewportH: number) => void;
  onChangeFloatRect: (rect: FloatRect) => void;
  onResetLayout: () => void;
  onExitToStudy: () => void;
  children: React.ReactNode;
}

export default function QuizPanelShell({
  dockMode,
  effectiveDockMode,
  collapsed,
  sideWidth,
  bottomHeight,
  floatRect,
  containerRef,
  title,
  compactSummary,
  onChangeDockMode,
  onToggleCollapsed,
  onResizeSide,
  onResizeBottom,
  onChangeFloatRect,
  onResetLayout,
  onExitToStudy,
  children,
}: QuizPanelShellProps) {
  const [containerSize, setContainerSize] = useState({ w: 960, h: 640 });
  const dragStateRef = useRef<{
    kind: 'move' | 'side' | 'bottom' | 'float-resize';
    startX: number;
    startY: number;
    startW: number;
    startH: number;
    startLeft: number;
    startTop: number;
  } | null>(null);
  const [activeDrag, setActiveDrag] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const sync = () => {
      setContainerSize({
        w: Math.max(320, el.clientWidth),
        h: Math.max(240, el.clientHeight),
      });
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [containerRef]);

  const clampedFloat = clampFloatRect(floatRect, containerSize.w, containerSize.h, collapsed);

  const beginDrag = (
    e: React.PointerEvent,
    kind: 'move' | 'side' | 'bottom' | 'float-resize',
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStateRef.current = {
      kind,
      startX: e.clientX,
      startY: e.clientY,
      startW: kind === 'side' ? sideWidth : clampedFloat.w,
      startH: kind === 'bottom' ? bottomHeight : clampedFloat.h,
      startLeft: clampedFloat.x,
      startTop: clampedFloat.y,
    };
    setActiveDrag(kind);
  };

  const handleDragMove = (e: React.PointerEvent) => {
    const st = dragStateRef.current;
    if (!st) return;
    e.preventDefault();
    e.stopPropagation();
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;

    if (st.kind === 'side') {
      onResizeSide(st.startW - dx);
    } else if (st.kind === 'bottom') {
      onResizeBottom(st.startH - dy, window.innerHeight || containerSize.h);
    } else if (st.kind === 'move') {
      const next = clampFloatRect(
        { x: st.startLeft + dx, y: st.startTop + dy, w: st.startW, h: st.startH },
        containerSize.w,
        containerSize.h,
        collapsed,
      );
      onChangeFloatRect(next);
    } else if (st.kind === 'float-resize') {
      const next = clampFloatRect(
        {
          x: st.startLeft,
          y: st.startTop,
          w: Math.max(FLOAT_MIN_W, st.startW + dx),
          h: Math.max(FLOAT_MIN_H, st.startH + dy),
        },
        containerSize.w,
        containerSize.h,
        false,
      );
      onChangeFloatRect(next);
    }
  };

  const endDrag = (e: React.PointerEvent) => {
    if (!dragStateRef.current) return;
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }
    dragStateRef.current = null;
    setActiveDrag(null);
  };

  const modeBtnClass = (active: boolean) =>
    `inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
      active
        ? 'bg-[#7DD1FF]/20 text-[#7DD1FF] ring-1 ring-[#7DD1FF]/60'
        : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
    }`;

  let wrapperClass = '';
  let wrapperStyle: React.CSSProperties = {};

  const maxBottomRatio = containerSize.w < 640 ? 0.46 : 0.65;

  if (effectiveDockMode === 'side') {
    wrapperClass =
      'relative z-20 flex h-full shrink-0 flex-col border-l border-[#3A404D] bg-[#1E2024]';
    wrapperStyle = { width: collapsed ? 230 : sideWidth };
  } else if (effectiveDockMode === 'bottom') {
    wrapperClass =
      'relative z-20 flex w-full shrink-0 flex-col border-t border-[#3A404D] bg-[#1E2024] pb-[env(safe-area-inset-bottom)]';
    wrapperStyle = collapsed
      ? {}
      : { height: Math.min(bottomHeight, Math.max(220, Math.round(containerSize.h * maxBottomRatio))) };
  } else {
    wrapperClass =
      'absolute z-30 flex flex-col overflow-hidden rounded-xl border border-[#3A404D] bg-[#1E2024]/96 shadow-2xl backdrop-blur';
    wrapperStyle = {
      left: clampedFloat.x,
      top: clampedFloat.y,
      width: clampedFloat.w,
      ...(collapsed ? {} : { maxHeight: clampedFloat.h }),
    };
  }

  return (
    <div
      className={wrapperClass}
      style={wrapperStyle}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Side mode left resize bar */}
      {effectiveDockMode === 'side' && !collapsed && (
        <div
          role="separator"
          aria-orientation="vertical"
          title="Kéo trái/phải để đổi độ rộng khung câu hỏi"
          onPointerDown={(e) => beginDrag(e, 'side')}
          onPointerMove={handleDragMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className={`group absolute inset-y-0 -left-1.5 z-30 flex w-3 cursor-col-resize touch-none items-center justify-center transition ${
            activeDrag === 'side' ? 'bg-[#7DD1FF]/35' : 'hover:bg-[#7DD1FF]/20'
          }`}
        >
          <span
            className={`h-10 w-1 rounded-full transition ${
              activeDrag === 'side' ? 'bg-[#7DD1FF]' : 'bg-slate-500/60 group-hover:bg-[#7DD1FF]'
            }`}
          />
        </div>
      )}

      {/* Bottom mode top resize bar */}
      {effectiveDockMode === 'bottom' && !collapsed && (
        <div
          role="separator"
          aria-orientation="horizontal"
          title="Kéo lên/xuống để đổi chiều cao khung câu hỏi"
          onPointerDown={(e) => beginDrag(e, 'bottom')}
          onPointerMove={handleDragMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className={`group absolute inset-x-0 -top-1.5 z-30 flex h-3 cursor-row-resize touch-none items-center justify-center transition ${
            activeDrag === 'bottom' ? 'bg-[#7DD1FF]/35' : 'hover:bg-[#7DD1FF]/20'
          }`}
        >
          <span
            className={`h-1 w-10 rounded-full transition ${
              activeDrag === 'bottom' ? 'bg-[#7DD1FF]' : 'bg-slate-500/60 group-hover:bg-[#7DD1FF]'
            }`}
          />
        </div>
      )}

      {/* Header bar */}
      <div
        onPointerDown={effectiveDockMode === 'float' ? (e) => beginDrag(e, 'move') : undefined}
        onPointerMove={effectiveDockMode === 'float' ? handleDragMove : undefined}
        onPointerUp={effectiveDockMode === 'float' ? endDrag : undefined}
        onPointerCancel={effectiveDockMode === 'float' ? endDrag : undefined}
        className={`flex h-9 shrink-0 select-none items-center justify-between gap-2 border-b border-[#3A404D] bg-[#16191F] px-2.5 ${
          effectiveDockMode === 'float' ? 'cursor-grab touch-none active:cursor-grabbing' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[11px] font-semibold text-slate-200">
          {effectiveDockMode === 'float' && (
            <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[#7DD1FF]" />
          )}
          <span className="truncate">{collapsed ? compactSummary : title}</span>
        </div>

        <div
          className="flex shrink-0 items-center gap-1"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Dock mode switcher (always visible when expanded; Cạnh shown from md+) */}
          {!collapsed && (
            <div className="inline-flex items-center gap-0.5 rounded-md border border-slate-800 bg-slate-950/60 p-0.5">
              <button
                type="button"
                onClick={() => onChangeDockMode('side')}
                title="Đặt khung câu hỏi ở cạnh phải (không che 3D)"
                aria-label="Đặt ở cạnh phải"
                className={`hidden md:inline-flex ${modeBtnClass(dockMode === 'side').replace(/^inline-flex\s*/, '')}`}
              >
                <PanelRight className="h-3 w-3" />
                <span className="hidden sm:inline">Cạnh</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeDockMode('bottom')}
                title="Đặt khung câu hỏi ở phía dưới (kéo lên/xuống)"
                aria-label="Đặt ở phía dưới"
                className={modeBtnClass(dockMode === 'bottom')}
              >
                <PanelBottom className="h-3 w-3" />
                <span className="hidden sm:inline">Dưới</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeDockMode('float')}
                title="Kéo thả tự do sang ngang, lên xuống & đổi kích thước"
                aria-label="Di chuyển tự do"
                className={modeBtnClass(dockMode === 'float')}
              >
                <Move className="h-3 w-3" />
                <span className="hidden sm:inline">Tự do</span>
              </button>
            </div>
          )}

          {effectiveDockMode === 'float' && (
            <button
              type="button"
              onClick={onResetLayout}
              title="Đặt lại vị trí & kích thước mặc định"
              className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-700/80 bg-slate-800/70 text-slate-300 hover:border-[#7DD1FF] hover:text-[#7DD1FF]"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleCollapsed}
            title={collapsed ? 'Mở khung câu hỏi' : 'Thu gọn để xem rõ mô hình 3D'}
            className="inline-flex h-6 items-center gap-0.5 rounded border border-slate-700/80 bg-slate-800/70 px-1.5 text-[10px] font-semibold text-slate-200 hover:border-[#7DD1FF] hover:text-[#7DD1FF]"
          >
            {collapsed ? (
              <>
                <ChevronUp className="h-3 w-3" />
                Mở
              </>
            ) : (
              <>
                <ChevronDown className="h-3 w-3" />
                Thu
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onExitToStudy}
            title="Quay lại chế độ Study"
            className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-700/80 bg-slate-800/70 text-slate-300 hover:border-rose-400 hover:text-rose-300"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Body stays mounted (CSS hidden when collapsed) so MCQ/Test state is never lost */}
      <div className={collapsed ? 'hidden' : 'min-h-0 flex-1 overflow-y-auto p-3'}>
        {children}
      </div>

      {/* Float mode bottom-right resize corner */}
      {effectiveDockMode === 'float' && !collapsed && (
        <div
          role="presentation"
          title="Kéo góc để đổi kích thước"
          onPointerDown={(e) => beginDrag(e, 'float-resize')}
          onPointerMove={handleDragMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className="absolute bottom-0 right-0 z-30 flex h-4 w-4 cursor-nwse-resize touch-none items-end justify-end p-0.5 text-slate-500 hover:text-[#7DD1FF]"
        >
          <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M11 3L3 11M11 7L7 11" />
          </svg>
        </div>
      )}
    </div>
  );
}
