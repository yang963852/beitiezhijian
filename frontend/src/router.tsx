/**
 * 路由表：四栏目、详情页与旧路径兼容（T28）。
 *
 * 抽成可导出的 routes 数组，App 用 createBrowserRouter 创建浏览器路由；
 * 测试可用 createMemoryRouter 复现真实路由，无需复制一份映射。
 *
 * 路径约定见 docs/DESIGN-T09-信息架构与路由设计.md：
 *   四栏目  /（访碑）、/chronology（编年）、/persons（书家）、/notes（笔记）
 *   详情    /works/:workId、/objects/:objectId、/places/:placeId、
 *           /persons/:personId、/notes/:noteId
 *   旧路径  永久重定向，保留查询串与 hash，replace 历史，不产生循环。
 */

import type { RouteObject } from "react-router-dom";
import { Shell } from "./components/layout/Shell";
import { LegacyRedirect } from "./components/LegacyRedirect";
import { RouteErrorView } from "./components/RouteErrorView";
import {
  CataloguePage,
  LibraryPage,
  MapPage,
  NoteDetailPage,
  NotesPage,
  NotFoundPage,
  ObjectDetailPage,
  PersonDetailPage,
  PlaceDetailPage,
  WorkDetailPage,
  WorksPage,
} from "./pages/lazy-pages";

export const routes: RouteObject[] = [
  {
    path: "/",
    element: <Shell />,
    // React Router 会在根 match 上先创建自己的错误边界；必须在此声明
    // errorElement，否则 lazy chunk 失败会落入默认英文错误页。
    errorElement: <RouteErrorView />,
    children: [
      // ── 四栏目 ──
      { index: true, element: <MapPage /> },
      { path: "chronology", element: <CataloguePage /> },
      { path: "persons", element: <LibraryPage /> },
      { path: "notes", element: <NotesPage /> },

      // ── 作品检索（独立入口，不设第五栏目）──
      { path: "works", element: <WorksPage /> },

      // ── 详情页 ──
      { path: "works/:workId", element: <WorkDetailPage /> },
      { path: "objects/:objectId", element: <ObjectDetailPage /> },
      { path: "places/:placeId", element: <PlaceDetailPage /> },
      { path: "persons/:personId", element: <PersonDetailPage /> },
      { path: "notes/:noteId", element: <NoteDetailPage /> },

      // ── 旧路径兼容（replace，永久保留）──
      { path: "catalogue", element: <LegacyRedirect build={() => "/chronology"} /> },
      { path: "library", element: <LegacyRedirect build={() => "/persons"} /> },
      {
        path: "work/:workId",
        element: <LegacyRedirect build={(p) => `/works/${p.workId ?? ""}`} />,
      },
      {
        path: "object/:objectId",
        element: <LegacyRedirect build={(p) => `/objects/${p.objectId ?? ""}`} />,
      },
      {
        path: "place/:placeId",
        element: <LegacyRedirect build={(p) => `/places/${p.placeId ?? ""}`} />,
      },
      {
        path: "person/:personId",
        element: <LegacyRedirect build={(p) => `/persons/${p.personId ?? ""}`} />,
      },

      // ── 404 ──
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];
