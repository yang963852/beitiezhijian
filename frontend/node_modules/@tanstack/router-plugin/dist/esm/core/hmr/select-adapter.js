import { createViteHmrStatement } from "./vite-adapter.js";
import { createWebpackHmrStatement } from "./webpack-adapter.js";
// src/core/hmr/select-adapter.ts
/**
* Dispatches to the HMR adapter of the bundler the plugin runs in. `hmrStyle`
* comes from the bundler-specific plugin entry (e.g. `rspack.ts` →
* `'webpack'`), not from user config.
*/
function createRouteHmrStatement(stableRouteOptionKeys, opts) {
	const routeId = opts.routeId === "/__root" ? "__root__" : opts.routeId;
	if (opts.hmrStyle === "webpack") return createWebpackHmrStatement(stableRouteOptionKeys, {
		targetFramework: opts.targetFramework,
		routeId
	});
	return createViteHmrStatement(stableRouteOptionKeys, { routeId });
}
export { createRouteHmrStatement };

//# sourceMappingURL=select-adapter.js.map