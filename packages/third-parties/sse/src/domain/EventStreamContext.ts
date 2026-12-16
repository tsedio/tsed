import {isBoolean, isDate, isNumber, isString} from "@tsed/core";
import type {EventEmitter} from "events";
import type {EventStreamOpts} from "../decorators/eventStream.js";
import type {Observable} from "rxjs";
import {PlatformContext} from "@tsed/platform-http";
import {PlatformResponseFilter} from "@tsed/platform-response-filter";

export type EventStreamContextOptions = {
  $ctx: PlatformContext;
} & EventStreamOpts;

export class EventStreamContext {
  private $ctx: PlatformContext;
  private opts: EventStreamOpts;
  private responseFilter: PlatformResponseFilter;
  #isDone = false;
  // object events are serialized asynchronously: chained so they keep their order and end() can wait for them
  #pending: Promise<unknown> = Promise.resolve();

  constructor({$ctx, ...opts}: EventStreamContextOptions) {
    this.$ctx = $ctx;

    this.opts = opts;
    this.responseFilter = this.$ctx.injector.get<PlatformResponseFilter>(PlatformResponseFilter)!;
  }

  writeHead(headers: Record<string, string> = {}) {
    this.on("close", () => {
      this.$ctx.logger.info({
        event: "SSE_CLOSED_BY_CLIENT"
      });
      this.$ctx.getRes().end();
      this.#isDone = true;
    });

    this.$ctx.getRes().writeHead(200, {
      ...this.opts.headers,
      ...headers,
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    });
  }

  on(event: string, listener: (...args: any[]) => void): this {
    this.$ctx.getRes().on(event, listener);
    return this;
  }

  subscribe(observable: Observable<unknown>) {
    const subscription = observable.subscribe({
      next: (data) => this.emit(this.opts.event, data),
      error: (error) => this.fail(error),
      complete: () => this.end()
    });

    return this.on("close", () => subscription.unsubscribe());
  }

  stream(stream: NodeJS.ReadableStream | EventEmitter) {
    const listener = (data: unknown) => {
      if (this.isDone()) {
        stream.off("data", listener);
      } else {
        this.emit(this.opts.event, data);
      }
    };

    const onError = (error: unknown) => this.fail(error);
    const onEnd = () => this.end();

    stream.on("data", listener);
    stream.once("error", onError);
    stream.once("end", onEnd);

    this.on("close", () => {
      stream.off("data", listener);
      stream.off("error", onError);
      stream.off("end", onEnd);
    });
  }

  emit(event: string | undefined, data: unknown) {
    if (this.isDone()) {
      return;
    }
    const {$ctx} = this;
    if (data === undefined) {
      return this;
    }

    if (Buffer.isBuffer(data)) {
      data = data.toString("utf8");
    }

    if (isBoolean(data) || isNumber(data) || isString(data) || isDate(data) || data === null) {
      this.write({
        event: event || "",
        data: JSON.stringify(data)
      });
      return this;
    }

    // transform now, so a producer mutating the object afterwards does not change this event
    const transformed = this.responseFilter.transform(data, $ctx as any);

    // allSettled: a rejected transform still waits for the earlier writes
    this.#pending = Promise.allSettled([transformed, this.#pending])
      .then(([result]) => {
        if (result.status === "rejected") {
          throw result.reason;
        }

        this.write({
          event: event || "",
          data: JSON.stringify(result.value)
        });
      })
      .catch((error) => $ctx.logger.error({event: "SSE_ERROR", error}));

    return this;
  }

  write(obj: Record<string, string>) {
    const values = Object.entries(obj)
      .map(([key, value]) => {
        return `${key}: ${value}`;
      })
      .join("\n");

    this.$ctx.getRes().write(`${values}\n\n`);
  }

  protected fail(error: unknown) {
    this.$ctx.logger.error({event: "SSE_ERROR", error});
    this.end();
  }

  isDone() {
    return this.#isDone;
  }

  end() {
    this.#isDone = true;
    this.#pending.then(() => this.$ctx.getRes().end());
  }
}
