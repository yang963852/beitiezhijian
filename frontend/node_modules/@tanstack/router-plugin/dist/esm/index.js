import { configSchema, getConfig } from "./core/config.js";
import { unpluginRouterGeneratorFactory } from "./core/router-generator-plugin.js";
import { createRouterPluginContext } from "./core/router-plugin-context.js";
import { defaultCodeSplitGroupings, splitRouteIdentNodes, tsrSplit } from "./core/constants.js";
export { configSchema, createRouterPluginContext, defaultCodeSplitGroupings, getConfig, splitRouteIdentNodes, tsrSplit, unpluginRouterGeneratorFactory };
