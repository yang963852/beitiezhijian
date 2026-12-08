import { createRouterGeneratorPlugin } from "./router-generator-plugin.js";
import { createRouterCodeSplitterPlugin } from "./router-code-splitter-plugin.js";
import { createRouterHmrPlugin } from "./router-hmr-plugin.js";
import { createRouterPluginContext } from "./router-plugin-context.js";
import { getConfig } from "@tanstack/router-generator";
// src/core/router-composed-plugin.ts
var INLINE_CSS_DEFAULT_DEFINES = {
	"process.env.TSS_INLINE_CSS_ENABLED": JSON.stringify("false"),
	"import.meta.env.TSS_INLINE_CSS_ENABLED": JSON.stringify("false")
};
function applyWebpackInlineCssDefaultDefinePlugin(compiler) {
	new compiler.webpack.DefinePlugin(INLINE_CSS_DEFAULT_DEFINES).apply(compiler);
}
function applyRspackInlineCssDefaultDefinePlugin(compiler) {
	new compiler.webpack.DefinePlugin(INLINE_CSS_DEFAULT_DEFINES).apply(compiler);
}
var unpluginRouterComposedFactory = (options = {}, meta) => {
	const ROOT = process.cwd();
	const userConfig = getConfig(typeof options === "function" ? options() : options, ROOT);
	const routerPluginContext = createRouterPluginContext();
	const hmrStyle = meta.framework === "webpack" || meta.framework === "rspack" ? "webpack" : "vite";
	const getPlugin = (plugin) => {
		if (!Array.isArray(plugin)) return [plugin];
		return plugin;
	};
	const routerGenerator = getPlugin(createRouterGeneratorPlugin(options, routerPluginContext));
	const routerCodeSplitter = getPlugin(createRouterCodeSplitterPlugin(options, routerPluginContext, hmrStyle));
	const result = [{
		name: "tanstack:router-inline-css-defaults",
		vite: { config() {
			return { define: { ...INLINE_CSS_DEFAULT_DEFINES } };
		} },
		webpack(compiler) {
			applyWebpackInlineCssDefaultDefinePlugin(compiler);
		},
		rspack(compiler) {
			applyRspackInlineCssDefaultDefinePlugin(compiler);
		},
		esbuild: { config(options) {
			options.define = {
				...INLINE_CSS_DEFAULT_DEFINES,
				...options.define
			};
		} }
	}, ...routerGenerator];
	if (userConfig.autoCodeSplitting) result.push(...routerCodeSplitter);
	if (!(process.env.NODE_ENV === "production") && !userConfig.autoCodeSplitting) {
		const routerHmr = getPlugin(createRouterHmrPlugin(options, routerPluginContext, hmrStyle));
		result.push(...routerHmr);
	}
	return result;
};
export { unpluginRouterComposedFactory };

//# sourceMappingURL=router-composed-plugin.js.map