import { lazy, Suspense, useEffect, useState } from 'react';
import ModuleHubApp, { type HubRoute } from './components/hub/ModuleHubApp';
import EmbryologyTimeline from './components/hub/EmbryologyTimeline';
import type { EmbryologySystemId } from './data/embryologyTimeline';
import type { LessonTab } from './components/hub/LessonReader';
import type { AtlasUrlState } from './types/anatomy';
import { parseAtlasUrlState } from './utils/atlasUrlState';

// Lazy-load the 3D Atlas so opening #/hub/<moduleId> never waits for Three.js
const AtlasApp = lazy(() => import('./App'));

type ParsedRoute =
  | { view: 'atlas'; urlState: AtlasUrlState }
  | { view: 'hub'; hubRoute: HubRoute }
  | { view: 'embryology'; systemId: EmbryologySystemId };

const VALID_TABS = new Set<LessonTab>(['summary', 'pdf', 'split', 'quiz', 'retry']);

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
    return { view: 'hub', hubRoute: { kind: 'hub', moduleId: decodeURIComponent(hubMatch[1]) } };
  }
  const folderMatch = path.match(/^\/folder\/([^/]+)\/([^/]+)/);
  if (folderMatch) {
    return {
      view: 'hub',
      hubRoute: {
        kind: 'folder',
        moduleId: decodeURIComponent(folderMatch[1]),
        folderId: decodeURIComponent(folderMatch[2]),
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
        moduleId: decodeURIComponent(lessonMatch[1]),
        lessonId: decodeURIComponent(lessonMatch[2]),
        tab: t && VALID_TABS.has(t) ? t : 'summary',
        questionId: params.get('q'),
      },
    };
  }
  const mixMatch = path.match(/^\/mix-exam\/([^/]+)/);
  if (mixMatch) {
    return { view: 'hub', hubRoute: { kind: 'mix', moduleId: decodeURIComponent(mixMatch[1]) } };
  }
  const retryMatch = path.match(/^\/retry\/([^/]+)/);
  if (retryMatch) {
    return { view: 'hub', hubRoute: { kind: 'retry', moduleId: decodeURIComponent(retryMatch[1]) } };
  }
  const embryoMatch = path.match(/^\/embryology(?:\/([^/]+))?/);
  if (embryoMatch) {
    const rawSys = embryoMatch[1] ? decodeURIComponent(embryoMatch[1]) : 'tieu-hoa';
    const systemId: EmbryologySystemId = rawSys === 'tim-mach' ? 'tim-mach' : 'tieu-hoa';
    return { view: 'embryology', systemId };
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
    const onHash = () => setParsed(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (parsed.view === 'hub') {
    return <ModuleHubApp route={parsed.hubRoute} />;
  }
  if (parsed.view === 'embryology') {
    return <EmbryologyTimeline systemId={parsed.systemId} />;
  }

  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[#0b0f17] text-sm text-slate-300">
          Đang khởi tạo 3D Organ Atlas...
        </div>
      }
    >
      <AtlasApp urlState={parsed.urlState} />
    </Suspense>
  );
}
