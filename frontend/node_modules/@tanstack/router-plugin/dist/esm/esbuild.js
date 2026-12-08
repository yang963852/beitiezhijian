import { configSchema, getConfig } from "./core/config.js";
import { createRouterGeneratorPlugin } from "./core/router-generator-plugin.js";
import { unpluginRouterComposedFactory } from "./core/router-composed-plugin.js";
import { createRouterPluginContext } from "./core/router-plugin-context.js";
import { createEsbuildPlugin } from "unplugin";
// src/esbuild.ts
var defaultRouterPluginContext = createRouterPluginContext();
var ESBUILD_SPLITTING_ERROR = "@tanstack/router-plugin: route code splitting (`autoCodeSplitting`) is not supported with esbuild. Use the generator alone (`TanStackRouterGeneratorEsbuild`), or set `autoCodeSplitting: false`.";
function refuseSplitting(options) {
	if ((typeof options === "function" ? options() : getConfig(options ?? {}, process.cwd())).autoCodeSplitting) throw new Error(ESBUILD_SPLITTING_ERROR);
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
	return createEsbuildPlugin((pluginOptions) => createRouterGeneratorPlugin(pluginOptions, pluginContext))(options);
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
	return createEsbuildPlugin(unpluginRouterComposedFactory)(options);
};
var tanstackRouter = TanStackRouterEsbuild;
export { TanStackRouterCodeSplitterEsbuild, TanStackRouterEsbuild, TanStackRouterEsbuild as default, TanStackRouterGeneratorEsbuild, configSchema, tanstackRouter };

//# sourceMappingURL=esbuild.js.map