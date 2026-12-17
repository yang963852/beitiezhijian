/**
 * 路由表：四栏目、详情页、旧路径兼容与中英文分版（T28）。
 *
 * 抽成可导出的 routes 数组，App 用 createBrowserRouter 创建浏览器路由；
 * 测试可用 createMemoryRouter 复现真实路由，无需复制一份映射。
 *
 * 路径约定：
 *   中文（默认，无前缀） /、/chronology、/persons、/notes、/works、详情页
 *   英文（/en 前缀）    /en、/en/chronology、/en/persons、/en/notes、/en/works、详情页
 *   旧路径             永久重定向，保留查询串与 hash，replace 历史，不产生循环。
 *
 * 语言由 URL 决定：中文保持旧地址不变，英文单独成版，便于分享与收录。
 */

import type { RouteObject } from "react-router-dom";
import { RootLayout, RouteErrorShell } from "./components/RootLayout";
import { LegacyRedirect } from "./components/LegacyRedirect";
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

/** 四栏目、作品检索与详情页：中文与 /en 共用同一组页面组件。 */
const pageRoutes: RouteObject[] = [
  { index: true, element: <MapPage /> },
  { path: "chronology", element: <CataloguePage /> },
  { path: "persons", element: <LibraryPage /> },
  { path: "notes", element: <NotesPage /> },

  // 作品检索（独立入口，不设第五栏目）
  { path: "works", element: <WorksPage /> },

  // 详情页
  { path: "works/:workId", element: <WorkDetailPage /> },
  { path: "objects/:objectId", element: <ObjectDetailPage /> },
  { path: "places/:placeId", element: <PlaceDetailPage /> },
  { path: "persons/:personId", element: <PersonDetailPage /> },
  { path: "notes/:noteId", element: <NoteDetailPage /> },
];

/** 旧路径兼容（replace，永久保留）；重定向目标由 LegacyRedirect 按当前语言加前缀。 */
const legacyRoutes: RouteObject[] = [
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
];

const notFoundRoute: RouteObject = { path: "*", element: <NotFoundPage /> };

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    // React Router 会在根 match 上先创建自己的错误边界；必须在此声明
    // errorElement，否则 lazy chunk 失败会落入默认英文错误页。
    errorElement: <RouteErrorShell />,
    children: [
      ...pageRoutes,
      ...legacyRoutes,
      notFoundRoute,
      // 英文版：与中文共用页面，仅路径多 /en 前缀。
      { path: "en", children: [...pageRoutes, ...legacyRoutes, notFoundRoute] },
    ],
  },
];
