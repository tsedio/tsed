import {InjectContext, Injectable} from "@tsed/di";
import type {InterceptorContext, InterceptorMethods} from "@tsed/di";
import {isObservable, isStream} from "@tsed/core";
import {EventStreamContext} from "../domain/EventStreamContext.js";
import type {Observable} from "rxjs";
import type {Readable} from "node:stream";
import type {PlatformContext} from "@tsed/platform-http";

@Injectable()
export class EventStreamInterceptor implements InterceptorMethods {
  @InjectContext()
  protected $ctx!: PlatformContext;

  async intercept(context: InterceptorContext): Promise<unknown> {
    const result = await context.next();
    const eventStream = this.$ctx.get<EventStreamContext>("EventStreamContext");

    if (eventStream) {
      if (isObservable(result)) {
        eventStream.subscribe(result as Observable<unknown>);

        return;
      }

      if (isStream(result)) {
        eventStream.stream(result as NodeJS.ReadableStream);
        // the handler owns this stream: release its file handle / cursor once the client is gone
        eventStream.on("close", () => (result as Partial<Readable>).destroy?.());

        return;
      }
    }

    return result;
  }
}
