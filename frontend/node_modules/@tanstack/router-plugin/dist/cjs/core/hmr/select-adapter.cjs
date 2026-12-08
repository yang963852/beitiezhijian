const require_vite_adapter = require("./vite-adapter.cjs");
const require_webpack_adapter = require("./webpack-adapter.cjs");
// src/core/hmr/select-adapter.ts
/**
* Dispatches to the HMR adapter of the bundler the plugin runs in. `hmrStyle`
* comes from the bundler-specific plugin entry (e.g. `rspack.ts` →
* `'webpack'`), not from user config.
*/
function createRouteHmrStatement(stableRouteOptionKeys, opts) {
	const routeId = opts.routeId === "/__root" ? "__root__" : opts.routeId;
	if (opts.hmrStyle === "webpack") return require_webpack_adapter.createWebpackHmrStatement(stableRouteOptionKeys, {
		targetFramework: opts.targetFramework,
		routeId
	});
	return require_vite_adapter.createViteHmrStatement(stableRouteOptionKeys, { routeId });
}
exports.createRouteHmrStatement = createRouteHmrStatement;

//# sourceMappingURL=select-adapter.cjs.map