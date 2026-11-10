import "@tsed/platform-multer/express";
import {Env, isArray, isFunction, isPromise, Type} from "@tsed/core";
import {IncomingMessage, ServerResponse} from "node:http";
import {OptionsJson, OptionsText, OptionsUrlencoded} from "body-parser";
import {
  adapter,
  application,
  createContext,
  PlatformAdapter,
  PlatformBuilder,
  PlatformContext,
  PlatformHandler,
  PlatformResponse,
  PlatformStaticsOptions
} from "@tsed/platform-http";
import {PlatformHandlerMetadata, PlatformHandlerType, PlatformLayer} from "@tsed/platform-router";
import {callInContext, constant, inject, logger} from "@tsed/di";
import {hooks} from "@tsed/hooks";
import {dirname, join} from "node:path";
import Express from "express";
import {PlatformExceptions} from "@tsed/platform-exceptions";
import {PlatformExpressHandler} from "../services/PlatformExpressHandler.js";
import {PlatformExpressResponse} from "../services/PlatformExpressResponse.js";
import {PlatformExpressStaticsOptions} from "../interfaces/PlatformExpressStaticsOptions.js";
import {convertPath} from "../utils/convertPath.js";
import {fileURLToPath} from "node:url";
import {readFileSync} from "node:fs";
import {staticsMiddleware} from "../middlewares/staticsMiddleware.js";

declare module "express" {
  export interface Request {
    id: string;
    $ctx: PlatformContext;
  }
}

function callNext(next: any, metadata: PlatformHandlerMetadata, $ctx: PlatformContext) {
  if (metadata.type !== PlatformHandlerType.RESPONSE_FN) {
    return next && $ctx.error && !$ctx.isDone() ? next($ctx.error) : next();
  }
}

/**
 * Call a Ts.ED handler, then Express next(): in the same tick when the handler is synchronous, once its promise
 * settles otherwise. `$ctx.error` is the error of the handler, or undefined when it succeeds.
 */
function runHandler(handler: Function, metadata: PlatformHandlerMetadata, $ctx: PlatformContext, next: any) {
  let result: unknown;

  try {
    result = handler($ctx);
  } catch (er) {
    $ctx.error = er;

    return callNext(next, metadata, $ctx);
  }

  if (isPromise(result)) {
    return result.then(
      () => {
        $ctx.error = undefined;

        return callNext(next, metadata, $ctx);
      },
      (er) => {
        $ctx.error = er;

        return callNext(next, metadata, $ctx);
      }
    );
  }

  $ctx.error = undefined;

  return callNext(next, metadata, $ctx);
}

declare global {
  namespace TsED {
    // export interface Router extends Express.Router {}

    export interface Application extends Express.Application {}

    export interface StaticsOptions extends PlatformExpressStaticsOptions {}

    export interface Request extends Express.Request {
      id: string;
      $ctx: PlatformContext;
    }
  }
}

function getVersion() {
  try {
    const v = constant("express.version");

    if (v) {
      return v;
    }

    const {version} = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.resolve("express"))), "package.json"), "utf8"));

    return `v${version.split(".")[0]}`;
  } catch (er) {
    return "v4";
  }
}

/**
 * @platform
 * @express
 */
export class PlatformExpress extends PlatformAdapter<Express.Application> {
  readonly NAME = "express";

  /**
   * Create new serverless application. In this mode, the component scan are disabled.
   * @param module
   * @param settings
   */
  static create(settings: Partial<TsED.Configuration>): PlatformBuilder<Express.Application>;
  static create(module: Type<any>, settings?: Partial<TsED.Configuration>): PlatformBuilder<Express.Application>;
  static create(module: Type<any> | Partial<TsED.Configuration>, settings?: Partial<TsED.Configuration>) {
    return new PlatformBuilder({
      httpsPort: false,
      httpPort: false,
      ...PlatformBuilder.options(PlatformExpress, module, settings)
    });
  }

  /**
   * Bootstrap a server application
   * @param module
   * @param settings
   */
  static bootstrap(settings: Partial<TsED.Configuration>): Promise<PlatformBuilder<Express.Application>>;
  static bootstrap(module: Type<any>, settings?: Partial<TsED.Configuration>): Promise<PlatformBuilder<Express.Application>>;
  static bootstrap(module: Type<any> | Partial<TsED.Configuration>, settings?: Partial<TsED.Configuration>) {
    return new PlatformBuilder<Express.Application>(PlatformBuilder.options(PlatformExpress, module, settings)).bootstrap();
  }

  async beforeLoadRoutes() {
    const {app} = this;

    // disable x-powered-by header
    constant<Env>("env") === Env.PROD && app.getApp().disable("x-powered-by");

    await this.configureViewsEngine();
  }

  afterLoadRoutes() {
    const {app} = this;
    const platformExceptions = inject(PlatformExceptions)!;

    // NOT FOUND
    app.use((req: any, res: any, next: any) => {
      const {$ctx} = req;
      !$ctx.isDone() && platformExceptions?.resourceNotFound(req.$ctx);
    });

    // EXCEPTION FILTERS
    app.use((err: any, req: any, res: any, next: any) => {
      const {$ctx} = req;
      !$ctx.isDone() && platformExceptions?.catch(err, $ctx);
    });

    return Promise.resolve();
  }

  mapLayers(layers: PlatformLayer[]) {
    const rawApp: any = this.app.getApp();
    const version = getVersion();

    for (const layer of layers) {
      const handlers = layer.getArgs(false);
      const {path, wildcard} = convertPath(layer.path, version as "v4" | "v5");

      layer.path = path;

      if (layer.method === "statics") {
        rawApp.use(path, this.statics(path, layer.opts as any));
        continue;
      }

      if (wildcard) {
        handlers.unshift(((req: Express.Request, _: any, next: Express.NextFunction) => {
          if (req.params["0"] && !req.params[wildcard]) {
            req.params[wildcard] = req.params["0"];
          }

          if (isArray(req.params[wildcard])) {
            req.params[wildcard] = req.params[wildcard].join("/");
          }

          if (wildcard === "wildcard") {
            req.params["*"] ||= req.params[wildcard];
          }

          next();
        }) as any);
      }

      rawApp[layer.method](path, ...handlers);
    }
  }

  mapHandler(handler: Function, metadata: PlatformHandlerMetadata) {
    if (metadata.type == PlatformHandlerType.ERR_MIDDLEWARE) {
      return (error: unknown, req: any, res: any, next: any) => {
        return callInContext(req.$ctx, () => {
          const {$ctx} = req;

          $ctx.next = next;
          $ctx.error = error;

          return runHandler(handler, metadata, $ctx, next);
        });
      };
    }

    return (req: any, res: any, next: any) => {
      return callInContext(req.$ctx, () => {
        const {$ctx} = req;
        $ctx.next = next;

        return runHandler(handler, metadata, $ctx, next);
      });
    };
  }

  useContext(): void {
    const invoke = createContext();
    const app = application();

    app.use((request: any, response: any, next: any) => {
      const $ctx = invoke({request, response});
      const run = () => {
        // "close" follows "finish", and is also the only event of a destroyed or aborted response
        $ctx.response.getRes().once("close", () => $ctx.finish());

        return callInContext($ctx, next);
      };

      // continue in the same tick when no $onRequest listener has to be awaited
      return hooks.has("$onRequest") ? $ctx.start().then(run) : run();
    });
  }

  createApp() {
    const app = constant<Express.Express>("express.app") || Express();

    return {
      app,
      callback: () => app
    };
  }

  statics(endpoint: string | RegExp, options: PlatformStaticsOptions) {
    const {root, ...props} = options;

    return staticsMiddleware(root, props);
  }

  bodyParser(type: "json" | "text" | "urlencoded", additionalOptions: any = {}): any {
    const opts = constant(`express.bodyParser.${type}`);

    let parser: any = Express[type];
    let options: OptionsJson & OptionsText & OptionsUrlencoded = {};

    if (isFunction(opts)) {
      parser = opts;
      options = {};
    }

    if (type === "urlencoded") {
      options.extended = true;
      this.app.getApp().set("query parser", "extended");
    }

    options.verify = (req: IncomingMessage & {rawBody: Buffer}, _res: ServerResponse, buffer: Buffer) => {
      const rawBody = constant(`rawBody`);

      if (rawBody) {
        req.rawBody = buffer;
      }

      return true;
    };

    return parser({...options, ...additionalOptions});
  }

  private async configureViewsEngine() {
    const {app} = this;

    try {
      const {exists, disabled} = constant<{exists?: boolean; disabled?: boolean}>("views") || {};

      if (exists && !disabled) {
        const {PlatformViews} = await import("@tsed/platform-views");
        const platformViews = inject(PlatformViews)!;
        const express = app.getApp();

        platformViews.getEngines().forEach(({extension, engine}) => {
          express.engine(extension, engine.render as any);
        });

        platformViews.viewEngine && express.set("view engine", platformViews.viewEngine);
        platformViews.root && express.set("views", platformViews.root);
      }
    } catch (error) {
      // istanbul ignore next
      logger().warn({
        event: "PLATFORM_VIEWS_ERROR",
        message: "Unable to configure the PlatformViews service on your environment.",
        error
      });
    }
  }
}

adapter(PlatformExpress, [
  {
    token: PlatformHandler,
    useClass: PlatformExpressHandler
  },
  {
    token: PlatformResponse,
    useClass: PlatformExpressResponse
  }
]);
