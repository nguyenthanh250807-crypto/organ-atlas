import { useState } from 'react';
import {
  ArrowLeft,
  Bone,
  ChevronDown,
  ChevronUp,
  Palette,
  Target,
  X,
} from 'lucide-react';
import type {
  LayerLevel,
  McqKind,
  OrganBundle,
  OrganBundleLayerId,
  OrganItem,
  SystemPayload,
} from '../types/anatomy';

const LAYER_META: { id: OrganBundleLayerId; label: string; color: string }[] = [
  { id: 'parenchyma', label: 'Cơ quan & Phân chia', color: '#fb923c' },
  { id: 'arterial', label: 'Động mạch cấp máu', color: '#ef4444' },
  { id: 'venous', label: 'Tĩnh mạch dẫn lưu', color: '#3b82f6' },
  { id: 'peritoneum', label: 'Mạc treo / Phúc mạc / Dây chằng', color: '#a3e635' },
  { id: 'nervous', label: 'Thần kinh liên quan', color: '#facc15' },
];

interface OrganFocusPanelProps {
  bundles: OrganBundle[];
  activeBundleId: string | null;
  enabledBundleLayers: Record<OrganBundleLayerId, boolean>;
  payloadCache: Record<string, SystemPayload>;
  selectedItemId: string | null;
  distinctColors: boolean;
  bonesLevel: LayerLevel;
  canQuizBundle: boolean;
  onSelectBundle: (bundleId: string) => void;
  onExitBundle: () => void;
  onToggleBundleLayer: (layerId: OrganBundleLayerId) => void;
  onToggleDistinctColors: () => void;
  onToggleBonesContext: () => void;
  onFocusOrganItem: (sys: string, fmaId: string) => void;
  onStartBundleQuiz: (targetMode: 'test' | 'mcq', kind?: McqKind) => void;
}

export default function OrganFocusPanel({
  bundles,
  activeBundleId,
  enabledBundleLayers,
  payloadCache,
  selectedItemId,
  distinctColors,
  bonesLevel,
  canQuizBundle,
  onSelectBundle,
  onExitBundle,
  onToggleBundleLayer,
  onToggleDistinctColors,
  onToggleBonesContext,
  onFocusOrganItem,
  onStartBundleQuiz,
}: OrganFocusPanelProps) {
  const [openLayerList, setOpenLayerList] = useState<OrganBundleLayerId | null>('parenchyma');

  const activeBundle = activeBundleId
    ? (bundles.find((b) => b.id === activeBundleId) ?? null)
    : null;

  const lookupItem = (sys: string, id: string): OrganItem | undefined =>
    payloadCache[sys]?.items.find((it) => it.id === id);

  if (!activeBundle) {
    const digestive = bundles.filter((b) => b.group === 'digestive');
    const others = bundles.filter((b) => b.group !== 'digestive');

    return (
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3.5">
        <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 text-[11px] leading-relaxed text-sky-100">
          Chọn 1 cơ quan để tách riêng <strong>phân thùy/đoạn</strong> kèm <strong>động mạch, tĩnh mạch, mạc treo &amp; thần kinh</strong> từ dữ liệu 3D thật.
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-300">
            <span>Hệ tiêu hóa — Ưu tiên ({digestive.length})</span>
          </div>
          <div className="space-y-1">
            {digestive.map((b) => {
              const ls = b.layers;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onSelectBundle(b.id)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-900/75 px-2.5 py-2 text-left transition hover:border-sky-400 hover:bg-slate-800/80"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-slate-100">
                      {b.nameVi}
                    </span>
                    <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9.5px] text-sky-300">
                      {b.totalItems} mục
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-[9.5px] text-slate-400">
                    <span className="text-orange-300">CQ:{ls.parenchyma.length}</span>
                    {ls.arterial.length > 0 && (
                      <span className="text-rose-300">ĐM:{ls.arterial.length}</span>
                    )}
                    {ls.venous.length > 0 && (
                      <span className="text-sky-300">TM:{ls.venous.length}</span>
                    )}
                    {ls.peritoneum.length > 0 && (
                      <span className="text-lime-300">Mạc:{ls.peritoneum.length}</span>
                    )}
                    {ls.nervous.length > 0 && (
                      <span className="text-yellow-300">TK:{ls.nervous.length}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {others.length > 0 && (
          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Các hệ khác ({others.length})
            </div>
            <div className="space-y-1">
              {others.map((b) => {
                const ls = b.layers;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onSelectBundle(b.id)}
                    className="w-full rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-2 text-left transition hover:border-sky-400"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-slate-100">
                        {b.nameVi}
                      </span>
                      <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-300">
                        {b.totalItems} mục
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5 text-[9.5px] text-slate-400">
                      <span className="text-orange-300">CQ:{ls.parenchyma.length}</span>
                      {ls.arterial.length > 0 && (
                        <span className="text-rose-300">ĐM:{ls.arterial.length}</span>
                      )}
                      {ls.venous.length > 0 && (
                        <span className="text-sky-300">TM:{ls.venous.length}</span>
                      )}
                      {ls.peritoneum.length > 0 && (
                        <span className="text-lime-300">Mạc:{ls.peritoneum.length}</span>
                      )}
                      {ls.nervous.length > 0 && (
                        <span className="text-yellow-300">TK:{ls.nervous.length}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3.5">
      <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-sky-300">
              <Target className="h-3 w-3" />
              Học chuyên sâu
            </div>
            <h4 className="mt-0.5 truncate text-sm font-bold text-slate-100">
              {activeBundle.nameVi}
            </h4>
            <p className="truncate text-[10.5px] text-slate-400">{activeBundle.nameEn}</p>
          </div>
          <button
            type="button"
            onClick={onExitBundle}
            title="Thoát chế độ cơ quan, quay về 12 hệ"
            aria-label="Thoát gói"
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-2 flex gap-1.5">
          <button
            type="button"
            onClick={onExitBundle}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-slate-700 bg-slate-900/80 px-2 py-1 text-[10.5px] font-semibold text-slate-200 hover:border-sky-400"
          >
            <ArrowLeft className="h-3 w-3" />
            Đổi cơ quan
          </button>
        </div>
      </div>

      {/* Quick visual helpers */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={onToggleDistinctColors}
          className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[10.5px] font-semibold transition ${
            distinctColors
              ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200'
              : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-sky-400'
          }`}
        >
          <Palette className="h-3 w-3" />
          Tô màu: {distinctColors ? 'BẬT' : 'TẮT'}
        </button>
        <button
          type="button"
          onClick={onToggleBonesContext}
          className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[10.5px] font-semibold transition ${
            bonesLevel > 0
              ? 'border-sky-400/70 bg-sky-500/15 text-sky-200'
              : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-sky-400'
          }`}
        >
          <Bone className="h-3 w-3" />
          Xương mốc: {bonesLevel > 0 ? 'MỜ' : 'TẮT'}
        </button>
      </div>

      {/* 5 Sub-layer switches */}
      <div>
        <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
          5 lớp giải phẫu của cơ quan
        </div>
        <div className="space-y-1.5">
          {LAYER_META.map((lm) => {
            const refs = activeBundle.layers[lm.id] ?? [];
            const empty = refs.length === 0;
            const on = !empty && enabledBundleLayers[lm.id];
            const isExpanded = openLayerList === lm.id && !empty;

            return (
              <div
                key={lm.id}
                className={`rounded-lg border transition ${
                  on
                    ? 'border-slate-700 bg-slate-900/85'
                    : 'border-slate-800/80 bg-slate-950/40 opacity-75'
                }`}
              >
                <div className="flex items-center gap-1.5 px-2 py-1.5">
                  <button
                    type="button"
                    disabled={empty}
                    onClick={() => setOpenLayerList(isExpanded ? null : lm.id)}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left disabled:cursor-default"
                  >
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: lm.color }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-semibold text-slate-100">
                        {lm.label}
                      </div>
                      <div className="text-[9.5px] text-slate-400">
                        {empty ? '0 — Chưa có dữ liệu 3D' : `${refs.length} cấu trúc`}
                      </div>
                    </div>
                    {!empty &&
                      (isExpanded ? (
                        <ChevronUp className="h-3 w-3 shrink-0 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
                      ))}
                  </button>
                  <button
                    type="button"
                    role="switch"
                    disabled={empty}
                    aria-checked={on}
                    aria-label={`Hiển thị ${lm.label}`}
                    onClick={() => onToggleBundleLayer(lm.id)}
                    className={`relative h-5 w-9 shrink-0 rounded-full border transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      on ? 'border-sky-400/70 bg-sky-500/60' : 'border-slate-700 bg-slate-800'
                    }`}
                  >
                    <span
                      className={`block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                        on ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                {isExpanded && (
                  <div className="max-h-40 space-y-0.5 overflow-y-auto border-t border-slate-800 p-1.5">
                    {refs.map((ref) => {
                      const item = lookupItem(ref.sys, ref.id);
                      const isSel = selectedItemId === ref.id;
                      return (
                        <button
                          key={`${ref.sys}-${ref.id}`}
                          type="button"
                          onClick={() => onFocusOrganItem(ref.sys, ref.id)}
                          className={`w-full rounded px-2 py-1 text-left text-[10.5px] transition ${
                            isSel
                              ? 'bg-sky-500/20 font-semibold text-sky-200 ring-1 ring-sky-400/50'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          <div className="truncate">{item?.nameVi ?? item?.nameEn ?? ref.id}</div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bundle Quiz actions */}
      <div className="rounded-lg border border-slate-800 bg-[#0b0f17] p-2.5">
        <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Luyện tập trong gói này
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!canQuizBundle}
            onClick={() => onStartBundleQuiz('test')}
            className="rounded-md border border-slate-700 bg-slate-800/90 px-2 py-1.5 text-[11px] font-semibold text-slate-100 hover:border-sky-400 hover:text-sky-200 disabled:opacity-40"
          >
            Điền tên gói này
          </button>
          <button
            type="button"
            disabled={!canQuizBundle}
            onClick={() => onStartBundleQuiz('mcq', 'name')}
            className="rounded-md border border-sky-400/60 bg-sky-500/15 px-2 py-1.5 text-[11px] font-semibold text-[#7DD1FF] hover:border-[#7DD1FF] disabled:opacity-40"
          >
            MCQ 2 gói này
          </button>
        </div>
      </div>
    </div>
  );
}
