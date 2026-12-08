Object.defineProperties(exports, {
	__esModule: { value: true },
	[Symbol.toStringTag]: { value: "Module" }
});
const require_config = require("./core/config.cjs");
const require_router_generator_plugin = require("./core/router-generator-plugin.cjs");
const require_router_composed_plugin = require("./core/router-composed-plugin.cjs");
const require_router_plugin_context = require("./core/router-plugin-context.cjs");
let unplugin = require("unplugin");
// src/esbuild.ts
var defaultRouterPluginContext = require_router_plugin_context.createRouterPluginContext();
var ESBUILD_SPLITTING_ERROR = "@tanstack/router-plugin: route code splitting (`autoCodeSplitting`) is not supported with esbuild. Use the generator alone (`TanStackRouterGeneratorEsbuild`), or set `autoCodeSplitting: false`.";
function refuseSplitting(options) {
	if ((typeof options === "function" ? options() : require_config.getConfig(options ?? {}, process.cwd())).autoCodeSplitting) throw new Error(ESBUILD_SPLITTING_ERROR);
}
/**
* @example
* ```ts
* export default {
*   plugins: [TanStackRouterGeneratorEsbuild()],
*   // ...
* }
* ```
*/
var TanStackRouterGeneratorEsbuild = (options, routerPluginContext) => {
	const pluginContext = routerPluginContext ?? defaultRouterPluginContext;
	return (0, unplugin.createEsbuildPlugin)((pluginOptions) => require_router_generator_plugin.createRouterGeneratorPlugin(pluginOptions, pluginContext))(options);
};
/**
* Route code splitting is not available with esbuild: this entry refuses
* clearly.
*/
var TanStackRouterCodeSplitterEsbuild = (_options, _routerPluginContext) => {
	throw new Error(ESBUILD_SPLITTING_ERROR);
};
/**
* @example
* ```ts
* export default {
*   plugins: [tanstackRouter()],
*   // ...
* }
* ```
*/
var TanStackRouterEsbuild = (options = {}) => {
	refuseSplitting(options);
	return (0, unplugin.createEsbuildPlugin)(require_router_composed_plugin.unpluginRouterComposedFactory)(options);
};
var tanstackRouter = TanStackRouterEsbuild;
exports.TanStackRouterCodeSplitterEsbuild = TanStackRouterCodeSplitterEsbuild;
exports.TanStackRouterEsbuild = TanStackRouterEsbuild;
exports.default = TanStackRouterEsbuild;
exports.TanStackRouterGeneratorEsbuild = TanStackRouterGeneratorEsbuild;
exports.configSchema = require_config.configSchema;
exports.tanstackRouter = tanstackRouter;

//# sourceMappingURL=esbuild.cjs.map