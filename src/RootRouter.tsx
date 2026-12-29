import { lazy, Suspense, useEffect, useState } from 'react';
import ModuleHubApp, { type HubRoute } from './components/hub/ModuleHubApp';
import EmbryologyTimeline from './components/hub/EmbryologyTimeline';
import type { EmbryologySystemId } from './data/embryologyTimeline';
import type { LessonTab } from './components/hub/LessonReader';
import type { AtlasUrlState } from './types/anatomy';
import { parseAtlasUrlState } from './utils/atlasUrlState';
import { recordRecentVisit, recordSessionVisitOnce } from './utils/visitHistory';

// Lazy-load the 3D Atlas and Atlas 2D so neither waits for unrelated bundles
const AtlasApp = lazy(() => import('./App'));
const Atlas2DApp = lazy(() => import('./components/atlas2d/Atlas2DApp'));
const Mixed2DNameItSession = lazy(() => import('./components/atlas2d/Mixed2DNameItSession'));
const ModelMaskingStudio = lazy(() => import('./components/atlas2d/ModelMaskingStudio'));

type ParsedRoute =
  | { view: 'atlas'; urlState: AtlasUrlState }
  | { view: 'atlas2d'; plateId: string | null; highlightLabelId: string | null }
  | { view: 'atlas2d-quiz'; group: string; count: string }
  | { view: 'atlas2d-masking'; plateId: string | null }
  | { view: 'hub'; hubRoute: HubRoute }
  | { view: 'embryology'; systemId: EmbryologySystemId };

const VALID_TABS = new Set<LessonTab>(['summary', 'pdf', 'split', 'quiz', 'retry']);

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function parseHash(rawHash: string): ParsedRoute {
  const hash = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
  const [pathPart, queryPart] = hash.split('?');
  const path = pathPart || '/';
  const params = new URLSearchParams(queryPart ?? '');

  if (path === '/hub' || path === '/hub/') {
    return { view: 'hub', hubRoute: { kind: 'hub', moduleId: 'tieu-hoa' } };
  }
  const hubMatch = path.match(/^\/hub\/([^/]+)/);
  if (hubMatch) {
    return { view: 'hub', hubRoute: { kind: 'hub', moduleId: safeDecode(hubMatch[1]) } };
  }
  const folderMatch = path.match(/^\/folder\/([^/]+)\/([^/]+)/);
  if (folderMatch) {
    return {
      view: 'hub',
      hubRoute: {
        kind: 'folder',
        moduleId: safeDecode(folderMatch[1]),
        folderId: safeDecode(folderMatch[2]),
      },
    };
  }
  const lessonMatch = path.match(/^\/lesson\/([^/]+)\/([^/]+)/);
  if (lessonMatch) {
    const t = params.get('tab') as LessonTab | null;
    return {
      view: 'hub',
      hubRoute: {
        kind: 'lesson',
        moduleId: safeDecode(lessonMatch[1]),
        lessonId: safeDecode(lessonMatch[2]),
        tab: t && VALID_TABS.has(t) ? t : 'summary',
        questionId: params.get('q'),
      },
    };
  }
  const mixMatch = path.match(/^\/mix-exam\/([^/]+)/);
  if (mixMatch) {
    return { view: 'hub', hubRoute: { kind: 'mix', moduleId: safeDecode(mixMatch[1]) } };
  }
  const retryMatch = path.match(/^\/retry\/([^/]+)/);
  if (retryMatch) {
    return { view: 'hub', hubRoute: { kind: 'retry', moduleId: safeDecode(retryMatch[1]) } };
  }
  const embryoMatch = path.match(/^\/embryology(?:\/([^/]+))?/);
  if (embryoMatch) {
    const rawSys = embryoMatch[1] ? safeDecode(embryoMatch[1]) : 'tieu-hoa';
    const systemId: EmbryologySystemId = rawSys === 'tim-mach' ? 'tim-mach' : 'tieu-hoa';
    return { view: 'embryology', systemId };
  }
  if (path === '/atlas-2d/quiz' || path === '/atlas-2d/quiz/') {
    return {
      view: 'atlas2d-quiz',
      group: params.get('group') || 'all',
      count: params.get('count') || '30',
    };
  }
  if (path === '/atlas-2d/masking' || path === '/atlas-2d/masking/') {
    return {
      view: 'atlas2d-masking',
      plateId: params.get('plate') ? safeDecode(params.get('plate')!) : null,
    };
  }
  const atlas2dMatch = path.match(/^\/atlas-2d(?:\/([^/]+))?\/?$/);
  if (atlas2dMatch) {
    return {
      view: 'atlas2d',
      plateId: atlas2dMatch[1] ? safeDecode(atlas2dMatch[1]) : null,
      highlightLabelId: params.get('highlight') || null,
    };
  }

  return {
    view: 'atlas',
    urlState: parseAtlasUrlState(params),
  };
}

export default function RootRouter() {
  const [parsed, setParsed] = useState<ParsedRoute>(() =>
    typeof window !== 'undefined'
      ? parseHash(window.location.hash)
      : { view: 'atlas', urlState: { body: 'male', systems: [], view: null, fma: null } },
  );

  useEffect(() => {
    recordSessionVisitOnce();
    const onHash = () => setParsed(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (parsed.view === 'atlas2d-quiz') {
      recordRecentVisit({
        id: 'quiz2d:mixed',
        kind: 'quiz2d',
        title: 'Bổ sung 2D · Name It',
        href: window.location.hash || '#/atlas-2d/quiz',
      });
    } else if (parsed.view === 'hub') {
      const mod = parsed.hubRoute.moduleId;
      recordRecentVisit({
        id: `hub:${mod}`,
        kind: 'hub',
        title: `Module ${mod === 'tieu-hoa' ? 'Tiêu hóa' : mod === 'ho-hap' ? 'Hô hấp' : mod === 'tim-mach' ? 'Tim mạch' : mod === 'tiet-nieu' ? 'Tiết niệu' : mod}`,
        href: window.location.hash || `#/hub/${mod}`,
      });
    } else if (parsed.view === 'embryology') {
      recordRecentVisit({
        id: `hub:embryo:${parsed.systemId}`,
        kind: 'hub',
        title: `Phôi thai · ${parsed.systemId === 'tim-mach' ? 'Tim mạch' : 'Tiêu hóa'}`,
        href: `#/embryology/${parsed.systemId}`,
      });
    }
  }, [parsed]);

  if (parsed.view === 'hub') {
    return <ModuleHubApp route={parsed.hubRoute} />;
  }
  if (parsed.view === 'embryology') {
    return <EmbryologyTimeline systemId={parsed.systemId} />;
  }
  if (parsed.view === 'atlas2d-quiz') {
    const parsedCount =
      parsed.count === 'all'
        ? 'all'
        : Number.isFinite(Number(parsed.count)) && Number(parsed.count) > 0
          ? Number(parsed.count)
          : 30;
    return (
      <Suspense
        fallback={
          <div className="flex h-dvh items-center justify-center bg-[#0b0f17] text-sm text-slate-300">
            Đang mở Bổ sung 2D · Name It...
          </div>
        }
      >
        <Mixed2DNameItSession
          initialGroup={parsed.group as import('./types/sections').SectionAtlasGroup | 'all'}
          initialCount={parsedCount}
        />
      </Suspense>
    );
  }
  if (parsed.view === 'atlas2d-masking') {
    return (
      <Suspense
        fallback={
          <div className="flex h-dvh items-center justify-center bg-[#0b0f17] text-sm text-slate-300">
            Đang mở Masking Studio...
          </div>
        }
      >
        <ModelMaskingStudio initialPlateId={parsed.plateId} />
      </Suspense>
    );
  }
  if (parsed.view === 'atlas2d') {
    return (
      <Suspense
        fallback={
          <div className="flex h-dvh items-center justify-center bg-[#0b0f17] text-sm text-slate-300">
            Đang mở thư viện Atlas 2D...
          </div>
        }
      >
        <Atlas2DApp plateId={parsed.plateId} highlightLabelId={parsed.highlightLabelId} />
      </Suspense>
    );
  }

  return (
    <Suspense
      fallback={
        <div className="flex h-dvh items-center justify-center bg-[#0b0f17] text-sm text-slate-300">
          Đang khởi tạo 3D Organ Atlas...
        </div>
      }
    >
      <AtlasApp urlState={parsed.urlState} />
    </Suspense>
  );
}
