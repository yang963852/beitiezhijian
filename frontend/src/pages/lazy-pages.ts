/**
 * 路由页面的懒加载出口。
 * 与路由表分离，避免路由模块同时导出组件与非组件（Fast Refresh 警告）。
 */

import { lazy } from "react";

export const MapPage = lazy(() => import("./MapPage").then((m) => ({ default: m.MapPage })));
export const WorksPage = lazy(() => import("./WorksPage").then((m) => ({ default: m.WorksPage })));
export const WorkDetailPage = lazy(() =>
  import("./WorkDetailPage").then((m) => ({ default: m.WorkDetailPage }))
);
export const ObjectDetailPage = lazy(() =>
  import("./ObjectDetailPage").then((m) => ({ default: m.ObjectDetailPage }))
);
export const PlaceDetailPage = lazy(() =>
  import("./PlaceDetailPage").then((m) => ({ default: m.PlaceDetailPage }))
);
export const CataloguePage = lazy(() =>
  import("./CataloguePage").then((m) => ({ default: m.CataloguePage }))
);
// Q1：LibraryPage 文件保留，T59 内部重构书家分组后切换引用。
export const LibraryPage = lazy(() =>
  import("./LibraryPage").then((m) => ({ default: m.LibraryPage }))
);
export const PersonDetailPage = lazy(() =>
  import("./PersonDetailPage").then((m) => ({ default: m.PersonDetailPage }))
);
export const NotesPage = lazy(() => import("./NotesPage").then((m) => ({ default: m.NotesPage })));
export const NoteDetailPage = lazy(() =>
  import("./NoteDetailPage").then((m) => ({ default: m.NoteDetailPage }))
);
export const NotFoundPage = lazy(() =>
  import("./NotFoundPage").then((m) => ({ default: m.NotFoundPage }))
);
