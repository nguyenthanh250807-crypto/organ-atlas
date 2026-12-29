export type MaskThemeId = 'sky' | 'paper' | 'beige' | 'gray';
export type MaskScopeMode = 'keep-landmarks' | 'active-only' | 'all';

export interface MaskThemeOption {
  id: MaskThemeId;
  label: string;
  swatch: string;
  /** Cover fill for light-background textbook/atlas plates (100% opaque) */
  fill: string;
  stroke: string;
  /** Cover fill for the currently tested/active label (100% opaque) */
  activeFill: string;
  activeStroke: string;
  /** Cover fill for dark-background radiology (CT/US) plates so they don't glare */
  darkBgFill: string;
  darkBgStroke: string;
  darkBgActiveFill: string;
  darkBgActiveStroke: string;
}

export const MASK_THEME_OPTIONS: ReadonlyArray<MaskThemeOption> = [
  {
    id: 'sky',
    label: 'Xanh dịu',
    swatch: '#dbeafe',
    fill: '#dbeafe',
    stroke: '#93c5fd',
    activeFill: '#bae6fd',
    activeStroke: '#0284c7',
    darkBgFill: '#334155',
    darkBgStroke: '#60a5fa',
    darkBgActiveFill: '#1e3a5f',
    darkBgActiveStroke: '#38bdf8',
  },
  {
    id: 'paper',
    label: 'Trùng nền',
    swatch: '#f8fafc',
    fill: '#f8fafc',
    stroke: '#cbd5e1',
    activeFill: '#fef3c7',
    activeStroke: '#d97706',
    darkBgFill: '#1e293b',
    darkBgStroke: '#475569',
    darkBgActiveFill: '#334155',
    darkBgActiveStroke: '#f59e0b',
  },
  {
    id: 'beige',
    label: 'Be dịu',
    swatch: '#f3ede0',
    fill: '#f3ede0',
    stroke: '#d4c8b0',
    activeFill: '#fde68a',
    activeStroke: '#d97706',
    darkBgFill: '#3b352d',
    darkBgStroke: '#786b59',
    darkBgActiveFill: '#4a3f2f',
    darkBgActiveStroke: '#fbbf24',
  },
  {
    id: 'gray',
    label: 'Xám dịu',
    swatch: '#e2e8f0',
    fill: '#e2e8f0',
    stroke: '#94a3b8',
    activeFill: '#cbd5e1',
    activeStroke: '#0284c7',
    darkBgFill: '#334155',
    darkBgStroke: '#64748b',
    darkBgActiveFill: '#475569',
    darkBgActiveStroke: '#38bdf8',
  },
];

export const MASK_SCOPE_OPTIONS: ReadonlyArray<{
  id: MaskScopeMode;
  label: string;
  title: string;
}> = [
  {
    id: 'keep-landmarks',
    label: 'Giữ mốc chính',
    title:
      'Không che các mốc dễ nhận biết (ĐM chủ, ĐM/TM lớn, gan/HPT gan, túi mật, ống mật chủ…) trừ khi chính mốc đó đang được hỏi',
  },
  {
    id: 'active-only',
    label: 'Chỉ câu hỏi',
    title: 'Chỉ che duy nhất nhãn đang được hỏi; giữ nguyên các nhãn khác để dễ định hướng',
  },
  {
    id: 'all',
    label: 'Che hết',
    title: 'Che toàn bộ nhãn trên hình (chế độ thi nghiêm ngặt)',
  },
];

const THEME_STORAGE_KEY = 'organ_atlas_mask_theme_v1';
const SCOPE_STORAGE_KEY = 'organ_atlas_mask_scope_v1';
const EASY_FIRST_STORAGE_KEY = 'organ_atlas_easy_first_v1';

export function loadMaskTheme(): MaskThemeId {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'sky' || raw === 'paper' || raw === 'beige' || raw === 'gray') {
      return raw;
    }
  } catch {
    // Ignore storage restriction
  }
  return 'sky';
}

export function saveMaskTheme(theme: MaskThemeId): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage restriction
  }
}

export function loadMaskScope(): MaskScopeMode {
  try {
    const raw = window.localStorage.getItem(SCOPE_STORAGE_KEY);
    if (raw === 'keep-landmarks' || raw === 'active-only' || raw === 'all') {
      return raw;
    }
  } catch {
    // Ignore storage restriction
  }
  return 'keep-landmarks';
}

export function saveMaskScope(scope: MaskScopeMode): void {
  try {
    window.localStorage.setItem(SCOPE_STORAGE_KEY, scope);
  } catch {
    // Ignore storage restriction
  }
}

export function loadEasyFirstPref(): boolean {
  try {
    const raw = window.localStorage.getItem(EASY_FIRST_STORAGE_KEY);
    if (raw === '0') return false;
    if (raw === '1') return true;
  } catch {
    // Ignore storage restriction
  }
  return true;
}

export function saveEasyFirstPref(enabled: boolean): void {
  try {
    window.localStorage.setItem(EASY_FIRST_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage restriction
  }
}

function normalizeLabelForLandmark(raw: string): string {
  return raw
    .replace(/^\d+[.)]\s*/, '')
    .replace(/đ/gi, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const RE_MAJOR_LANDMARK =
  /^(dong mach chu|aorta|dong mach than tang|dong mach gan( chung| rieng| phai| trai)?|dong mach lach|dong mach mac treo trang( tren| duoi)?|dong mach than( phai| trai)?|dong mach chau( chung| trong| ngoai)?|dong mach vi( phai| trai)?|dong mach phoi|tinh mach chu( tren| duoi)?|vena cava|tinh mach cua( gan| phai| trai)?|than tinh mach cua|portal vein|tinh mach gan( phai| trai| giua)?|hepatic vein|tinh mach lach|tinh mach mac treo trang( tren| duoi)?|tinh mach than( phai| trai)?|ha phan thuy( gan)?( [ivx]+)?|thuy phai gan|thuy trai gan|thuy duoi( gan)?|thuy vuong( gan)?|tui mat|gallbladder|ong mat chu|ong gan chung|ong gan phai|ong gan trai|ong tuy chinh|da day|thuc quan|ta trang|hong trang|hoi trang|manh trang|ruot thua|ket trang( len| ngang| xuong| xich ma| sigma)?|dai trang( len| ngang| xuong| xich ma| sigma)?|truc trang|co hoanh|khi quan|bang quang|nieu quan( phai| trai)?|gan|tuy|nhu mo tuy|lach|la lach|than( phai| trai)?|tim|phoi( phai| trai)?)\b/i;

/**
 * Returns true if the label names a major, easily recognizable anatomical landmark
 * (aorta, main arteries/veins, liver/Couinaud segments, gallbladder, CBD, main organs)
 * that serves as a helpful visual anchor when not actively being tested.
 */
export function isRecognizableLandmarkLabel(text: string): boolean {
  const norm = normalizeLabelForLandmark(text);
  if (!norm) return false;
  // Avoid flagging tiny sub-branches, sphincters, papillae, or microscopic details as major landmarks
  if (
    /^(nhanh |te bao |lop |tang |vung |khe |ranh |lo |hach |dam roi |co vong |nhu |bong |day chang |mac |van |xoang |cot |ngach |khuyet |goc |bo |mat )/.test(
      norm,
    )
  ) {
    return false;
  }
  return RE_MAJOR_LANDMARK.test(norm);
}

/**
 * Decides whether a label box should be covered given the active MaskScopeMode.
 * In 'keep-landmarks' mode, recognizable landmarks stay visible as anchors EXCEPT when
 * they are the current active question being asked.
 */
export function shouldCoverBox(
  scope: MaskScopeMode,
  opts: { isActive: boolean; isLandmark: boolean },
): boolean {
  if (scope === 'all') return true;
  if (scope === 'active-only') return opts.isActive;
  // 'keep-landmarks': always cover active question, leave non-active major landmarks uncovered
  return opts.isActive || !opts.isLandmark;
}

export function getMaskColors(
  themeId: MaskThemeId,
  options: { isActive?: boolean; isSelected?: boolean; isDarkBackground?: boolean } = {},
): { fill: string; stroke: string } {
  const preset =
    MASK_THEME_OPTIONS.find((opt) => opt.id === themeId) ?? MASK_THEME_OPTIONS[0];
  const isDark = Boolean(options.isDarkBackground);
  if (options.isActive) {
    return {
      fill: isDark ? preset.darkBgActiveFill : preset.activeFill,
      stroke: isDark ? preset.darkBgActiveStroke : preset.activeStroke,
    };
  }
  if (options.isSelected) {
    return {
      fill: isDark ? preset.darkBgFill : preset.fill,
      stroke: '#0284c7',
    };
  }
  return {
    fill: isDark ? preset.darkBgFill : preset.fill,
    stroke: isDark ? preset.darkBgStroke : preset.stroke,
  };
}

/** True for radiology plates (CT/US dark background) except the white Couinaud schematic diagram. */
export function isDarkBackgroundPlate(plate: {
  plateId?: string;
  category?: string;
}): boolean {
  if (plate.category !== 'radiology') return false;
  return plate.plateId !== 'cdha_liver_couinaud_diagram';
}
