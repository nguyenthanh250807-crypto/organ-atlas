import { useCallback, useEffect, useState } from 'react';
import type { LayerLevel, QuizDockMode } from '../types/anatomy';

export const QUIZ_LAYOUT_STORAGE_KEY = 'organ_atlas_ui_prefs_v1';

export interface FloatRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface QuizPanelPrefs {
  dockMode: QuizDockMode;
  collapsed: boolean;
  sideWidth: number;
  bottomHeight: number;
  floatRect: FloatRect;
  bonesLevel: LayerLevel;
  diaphragmLevel: LayerLevel;
  abdominalWallLevel: LayerLevel;
  bodySilhouetteLevel: LayerLevel;
}

export const SIDE_WIDTH_MIN = 300;
export const SIDE_WIDTH_MAX = 560;
export const DEFAULT_SIDE_WIDTH = 390;

export const BOTTOM_HEIGHT_MIN = 170;
export const BOTTOM_HEIGHT_MAX_RATIO = 0.65;
export const DEFAULT_BOTTOM_HEIGHT = 285;

export const FLOAT_MIN_W = 310;
export const FLOAT_MIN_H = 210;
export const FLOAT_HEADER_H = 40;
export const DEFAULT_FLOAT_RECT: FloatRect = { x: 24, y: 56, w: 460, h: 430 };

export const DEFAULT_QUIZ_PANEL_PREFS: QuizPanelPrefs = {
  dockMode: 'side',
  collapsed: false,
  sideWidth: DEFAULT_SIDE_WIDTH,
  bottomHeight: DEFAULT_BOTTOM_HEIGHT,
  floatRect: { ...DEFAULT_FLOAT_RECT },
  bonesLevel: 1,
  diaphragmLevel: 1,
  abdominalWallLevel: 0,
  bodySilhouetteLevel: 1,
};

export function clampSideWidth(w: number): number {
  if (!Number.isFinite(w)) return DEFAULT_SIDE_WIDTH;
  return Math.round(Math.min(SIDE_WIDTH_MAX, Math.max(SIDE_WIDTH_MIN, w)));
}

export function clampBottomHeight(h: number, viewportH: number): number {
  const safeVh = Number.isFinite(viewportH) && viewportH > 0 ? viewportH : 800;
  const maxH = Math.max(BOTTOM_HEIGHT_MIN, Math.floor(safeVh * BOTTOM_HEIGHT_MAX_RATIO));
  if (!Number.isFinite(h)) return Math.min(DEFAULT_BOTTOM_HEIGHT, maxH);
  return Math.round(Math.min(maxH, Math.max(BOTTOM_HEIGHT_MIN, h)));
}

export function clampFloatRect(
  rect: FloatRect,
  containerW: number,
  containerH: number,
  collapsed = false,
): FloatRect {
  const safeCW = Number.isFinite(containerW) && containerW > 0 ? containerW : 800;
  const safeCH = Number.isFinite(containerH) && containerH > 0 ? containerH : 600;
  const pad = 8;

  const maxW = Math.max(FLOAT_MIN_W, safeCW - pad * 2);
  const maxH = Math.max(FLOAT_MIN_H, safeCH - pad * 2);

  const rawW = Number.isFinite(rect.w) ? rect.w : DEFAULT_FLOAT_RECT.w;
  const rawH = Number.isFinite(rect.h) ? rect.h : DEFAULT_FLOAT_RECT.h;

  const w = Math.round(Math.min(Math.min(safeCW - pad * 2 > 0 ? safeCW - pad * 2 : FLOAT_MIN_W, maxW), Math.max(Math.min(FLOAT_MIN_W, safeCW - pad * 2), rawW)));
  const h = Math.round(Math.min(maxH, Math.max(Math.min(FLOAT_MIN_H, maxH), rawH)));

  const effectiveH = collapsed ? Math.min(FLOAT_HEADER_H + 8, safeCH) : h;

  const minX = 0;
  const minY = 0;
  const maxX = Math.max(0, safeCW - w);
  const maxY = Math.max(0, safeCH - effectiveH);

  const rawX = Number.isFinite(rect.x) ? rect.x : DEFAULT_FLOAT_RECT.x;
  const rawY = Number.isFinite(rect.y) ? rect.y : DEFAULT_FLOAT_RECT.y;

  const x = Math.round(Math.min(maxX, Math.max(minX, rawX)));
  const y = Math.round(Math.min(maxY, Math.max(minY, rawY)));

  return { x, y, w, h };
}

function isValidDockMode(v: unknown): v is QuizDockMode {
  return v === 'side' || v === 'bottom' || v === 'float';
}

function isValidLayerLevel(v: unknown): v is LayerLevel {
  return v === 0 || v === 1 || v === 2;
}

export function loadQuizPanelPrefs(): QuizPanelPrefs {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_QUIZ_PANEL_PREFS, floatRect: { ...DEFAULT_FLOAT_RECT } };
    }
    const raw = window.localStorage.getItem(QUIZ_LAYOUT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_QUIZ_PANEL_PREFS, floatRect: { ...DEFAULT_FLOAT_RECT } };
    const parsed = JSON.parse(raw) as Partial<QuizPanelPrefs>;
    const fr = parsed.floatRect;
    return {
      dockMode: isValidDockMode(parsed.dockMode) ? parsed.dockMode : DEFAULT_QUIZ_PANEL_PREFS.dockMode,
      collapsed: typeof parsed.collapsed === 'boolean' ? parsed.collapsed : false,
      sideWidth: clampSideWidth(typeof parsed.sideWidth === 'number' ? parsed.sideWidth : DEFAULT_SIDE_WIDTH),
      bottomHeight: clampBottomHeight(
        typeof parsed.bottomHeight === 'number' ? parsed.bottomHeight : DEFAULT_BOTTOM_HEIGHT,
        window.innerHeight || 800,
      ),
      floatRect: {
        x: typeof fr?.x === 'number' && Number.isFinite(fr.x) ? fr.x : DEFAULT_FLOAT_RECT.x,
        y: typeof fr?.y === 'number' && Number.isFinite(fr.y) ? fr.y : DEFAULT_FLOAT_RECT.y,
        w: typeof fr?.w === 'number' && Number.isFinite(fr.w) ? fr.w : DEFAULT_FLOAT_RECT.w,
        h: typeof fr?.h === 'number' && Number.isFinite(fr.h) ? fr.h : DEFAULT_FLOAT_RECT.h,
      },
      bonesLevel: isValidLayerLevel(parsed.bonesLevel) ? parsed.bonesLevel : 1,
      diaphragmLevel: isValidLayerLevel(parsed.diaphragmLevel) ? parsed.diaphragmLevel : 1,
      abdominalWallLevel: isValidLayerLevel(parsed.abdominalWallLevel) ? parsed.abdominalWallLevel : 0,
      bodySilhouetteLevel: isValidLayerLevel(parsed.bodySilhouetteLevel) ? parsed.bodySilhouetteLevel : 1,
    };
  } catch {
    return { ...DEFAULT_QUIZ_PANEL_PREFS, floatRect: { ...DEFAULT_FLOAT_RECT } };
  }
}

export function saveQuizPanelPrefs(prefs: QuizPanelPrefs): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(QUIZ_LAYOUT_STORAGE_KEY, JSON.stringify(prefs));
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function useQuizPanelLayout() {
  const [prefs, setPrefs] = useState<QuizPanelPrefs>(() => loadQuizPanelPrefs());

  useEffect(() => {
    saveQuizPanelPrefs(prefs);
  }, [prefs]);

  const setDockMode = useCallback((dockMode: QuizDockMode) => {
    setPrefs((p) => ({ ...p, dockMode }));
  }, []);

  const setCollapsed = useCallback((collapsed: boolean) => {
    setPrefs((p) => ({ ...p, collapsed }));
  }, []);

  const toggleCollapsed = useCallback(() => {
    setPrefs((p) => ({ ...p, collapsed: !p.collapsed }));
  }, []);

  const setSideWidth = useCallback((w: number) => {
    setPrefs((p) => ({ ...p, sideWidth: clampSideWidth(w) }));
  }, []);

  const setBottomHeight = useCallback((h: number, viewportH: number) => {
    setPrefs((p) => ({ ...p, bottomHeight: clampBottomHeight(h, viewportH) }));
  }, []);

  const setFloatRect = useCallback((rect: FloatRect) => {
    setPrefs((p) => ({ ...p, floatRect: rect }));
  }, []);

  const setBonesLevel = useCallback((bonesLevel: LayerLevel) => {
    setPrefs((p) => ({ ...p, bonesLevel }));
  }, []);

  const setDiaphragmLevel = useCallback((diaphragmLevel: LayerLevel) => {
    setPrefs((p) => ({ ...p, diaphragmLevel }));
  }, []);

  const setAbdominalWallLevel = useCallback((abdominalWallLevel: LayerLevel) => {
    setPrefs((p) => ({ ...p, abdominalWallLevel }));
  }, []);

  const setBodySilhouetteLevel = useCallback((bodySilhouetteLevel: LayerLevel) => {
    setPrefs((p) => ({ ...p, bodySilhouetteLevel }));
  }, []);

  const resetPanelLayout = useCallback(() => {
    setPrefs((p) => ({
      ...p,
      collapsed: false,
      sideWidth: DEFAULT_SIDE_WIDTH,
      bottomHeight: DEFAULT_BOTTOM_HEIGHT,
      floatRect: { ...DEFAULT_FLOAT_RECT },
    }));
  }, []);

  return {
    ...prefs,
    setDockMode,
    setCollapsed,
    toggleCollapsed,
    setSideWidth,
    setBottomHeight,
    setFloatRect,
    setBonesLevel,
    setDiaphragmLevel,
    setAbdominalWallLevel,
    setBodySilhouetteLevel,
    resetPanelLayout,
  };
}
