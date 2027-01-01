import {DIContext, ProviderType, constant, inject, injectable} from "@tsed/di";
import type {Field, Options} from "multer";
import {MULTER_MIDDLEWARE, MULTER_MODULE, PLATFORM_MULTER_OPTIONS} from "../constants/constants.js";
import {Context} from "@tsed/platform-params";
import {JsonMethodStore} from "@tsed/schema";
import {MiddlewareMethods} from "@tsed/platform-middlewares";
import {MulterException} from "../errors/MulterException.js";

/**
 * @middleware
 */
export class PlatformMulterMiddleware implements MiddlewareMethods {
  async use(@Context() ctx: DIContext & {endpoint: JsonMethodStore}) {
    try {
      const middleware = await this.getMiddleware(ctx.endpoint);

      return await middleware(ctx.getRequest(), ctx.getResponse());
    } catch (er) {
      const error = er as {code?: string};

      if (error.code) {
        throw new MulterException(error as any);
      }

      throw error;
    }
  }

  // multer creates the upload directory synchronously each time it's called
  protected getMiddleware(endpoint: JsonMethodStore): Promise<any> {
    const cached = endpoint.store.get(MULTER_MIDDLEWARE);

    // the store outlives the application, and the next one can have other multer options
    if (cached?.owner === this) {
      return cached.middleware;
    }

    const middleware = this.createMiddleware(endpoint);
    middleware.catch(() => endpoint.store.set(MULTER_MIDDLEWARE, undefined));
    endpoint.store.set(MULTER_MIDDLEWARE, {owner: this, middleware});

    return middleware;
  }

  protected async createMiddleware(endpoint: JsonMethodStore) {
    const {fields, options = {}} = endpoint.get<{
      fields: Field[];
      options: Options;
    }>(PLATFORM_MULTER_OPTIONS);

    const settings: Options = {
      ...constant<Options>("multer", {}),
      ...options
    };

    /* istanbul ignore next */
    if (settings.storage) {
      settings.dest = undefined;
    }

    const {get} = await inject<Promise<MULTER_MODULE>>(MULTER_MODULE);

    return get(settings).fields(fields);
  }
}

injectable(PlatformMulterMiddleware).type(ProviderType.MIDDLEWARE).priority(-10);
