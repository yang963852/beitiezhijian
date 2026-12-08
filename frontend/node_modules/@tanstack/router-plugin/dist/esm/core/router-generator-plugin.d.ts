import { UnpluginFactory } from 'unplugin';
import { Config } from './config.js';
import { RouterGeneratorHostOptions } from './host-options.js';
import { RouterPluginContext } from './router-plugin-context.js';
export declare function createRouterGeneratorPlugin(options: Partial<Config | (() => Config)> | undefined, routerPluginContext: RouterPluginContext, hostOptions?: RouterGeneratorHostOptions): ReturnType<UnpluginFactory<Partial<Config | (() => Config)> | undefined>>;
export declare const unpluginRouterGeneratorFactory: UnpluginFactory<Partial<Config | (() => Config)> | undefined>;
