import {BaseContext, constant, inject, injectable} from "@tsed/di";
import {PLATFORM_CONTENT_TYPES_CONTAINER} from "./PlatformContentTypesContainer.js";
import {PLATFORM_CONTENT_TYPE_RESOLVER} from "./PlatformContentTypeResolver.js";
import {TemplateRenderError} from "../errors/TemplateRenderError.js";
import {isSerializable, isString} from "@tsed/core";
import {serialize} from "@tsed/json-mapper";

/**
 * PlatformResponseFilter is responsible for transforming the response data
 * to the appropriate format based on the endpoint metadata and context.
 *
 * @platform
 */
export class PlatformResponseFilter {
  protected additionalProperties = constant<boolean>("additionalProperties");
  protected container = inject(PLATFORM_CONTENT_TYPES_CONTAINER);
  protected contentTypeResolver = inject(PLATFORM_CONTENT_TYPE_RESOLVER);

  /**
   * Transform the data to the right format.
   * @param data The data to transform.
   * @param $ctx The context.
   */
  async transform(data: unknown, $ctx: BaseContext): Promise<unknown> {
    const {endpoint} = $ctx;

    if (endpoint) {
      if (endpoint.view) {
        data = await this.renderView(data, $ctx);
      } else if (isSerializable(data)) {
        data = await this.serialize(data, $ctx);
      }
    }

    return this.resolve(data, $ctx);
  }

  /**
   * Render the view with the given data.
   * @param data The data to render.
   * @param $ctx The context.
   * @protected
   */
  protected async renderView(data: unknown, $ctx: BaseContext) {
    const {response, endpoint} = $ctx;
    try {
      const {path, options} = endpoint.view;

      return await response.render(path, {...options, ...(data as object), $ctx});
    } catch (err) {
      throw new TemplateRenderError(endpoint.targetName, endpoint.propertyKey, err as Error);
    }
  }

  /**
   * Serialize data before calling filters
   * @param data
   * @param ctx
   */
  protected async serialize(data: unknown, ctx: BaseContext) {
    const {response, endpoint} = ctx;

    const responseOpts = endpoint.getResponseOptions(response.statusCode, {
      includes: this.getIncludes(ctx)
    });

    data = serialize(data, {
      useAlias: true,
      additionalProperties: this.additionalProperties,
      ...responseOpts,
      endpoint: true
    });

    return data;
  }

  protected resolve(data: any, ctx: BaseContext) {
    const {response} = ctx;

    if (ctx.endpoint?.operation) {
      const bestContentType = this.contentTypeResolver(data, ctx);

      bestContentType && response.contentType(bestContentType);

      const resolved = this.container.resolve(bestContentType);

      if (resolved) {
        return resolved.transform(data, ctx);
      }
    }

    return data;
  }

  protected getIncludes(ctx: BaseContext) {
    if (ctx.request.query.includes) {
      const values = [].concat(ctx.request.query.includes);
      const includes = values.filter(isString).flatMap((include: string) => include.split(","));

      // only non string values (ex: ?includes[a]=b) must behave like no includes; an explicit [] is kept
      return includes.length || !values.length ? includes : undefined;
    }

    return undefined;
  }
}

injectable(PlatformResponseFilter);
