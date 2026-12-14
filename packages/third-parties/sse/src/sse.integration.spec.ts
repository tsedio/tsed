import {Get, Name, Returns, getSpec, s} from "@tsed/schema";
import {Context} from "@tsed/platform-params";
import {Controller} from "@tsed/di";
import {EventStream} from "./decorators/eventStream.js";
import {EventStreamContext} from "./domain/EventStreamContext.js";
import {EventStreamCtx} from "./decorators/eventStreamCtx.js";
import {PlatformContext} from "@tsed/platform-http";
import {PlatformTest} from "@tsed/platform-http/testing";
import {EventEmitter} from "node:events";
import {Readable} from "node:stream";
import {runInContext} from "@tsed/di";
import {EventStreamInterceptor} from "./interceptors/EventStreamInterceptor.js";
import {Subject} from "rxjs";

function make(eventStream: EventStreamCtx, cb: () => any) {
  let intervalId: ReturnType<typeof setInterval>;

  eventStream.on("close", () => {
    clearInterval(intervalId);
  });

  eventStream.on("end", () => {
    clearInterval(intervalId);
  });

  intervalId = setInterval(() => {
    // Ts.ED support Model serialization using json-mapper here
    eventStream.emit("event", cb());
  }, 200);
}

class Model {
  @Name("id")
  _id: string;
}

@Controller("/sse")
export class MyCtrl {
  @Get("/scenario1")
  @EventStream()
  scenario1(@EventStreamCtx() eventStream: EventStreamCtx) {
    make(eventStream, () => new Date());
  }

  @Get("/scenario2")
  @EventStream()
  scenario2(@EventStreamCtx() eventStream: EventStreamCtx) {
    make(eventStream, () => false);
  }

  @Get("/scenario3")
  @EventStream()
  scenario3(@EventStreamCtx() eventStream: EventStreamCtx) {
    make(eventStream, () => 0);
  }

  @Get("/scenario4")
  @EventStream()
  scenario4(@EventStreamCtx() eventStream: EventStreamCtx) {
    make(eventStream, () => ({
      date: new Date(),
      message: "Hello"
    }));
  }

  @Get("/scenario5")
  @EventStream()
  @(Returns(200).Type(Model))
  scenario5(@EventStreamCtx() eventStream: EventStreamCtx, @Context() $ctx: PlatformContext) {
    make(eventStream, () => {
      const model = new Model();
      model._id = new Date().toISOString();

      return model;
    });
  }
}

async function getControllerFixture(scenario: string) {
  const controller = await PlatformTest.invoke<MyCtrl>(MyCtrl);

  const endpoint = s.store.method(MyCtrl, scenario);
  const $ctx = PlatformTest.createRequestContext({
    endpoint
  });
  const eventStream = new EventStreamContext({
    $ctx
  });

  return {controller, endpoint, eventStream, $ctx};
}

describe("SSE integration", () => {
  beforeEach(() => PlatformTest.create());
  afterEach(() => PlatformTest.reset());
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2025-01-01T00:00:00Z").getTime()
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it("should generate the swagger spec", () => {
    expect(getSpec(MyCtrl)).toMatchSnapshot();
  });

  describe("Scenario1 - Date/String", () => {
    it("should pass the new EventStreamContext to function and process message", async () => {
      const {controller, eventStream} = await getControllerFixture("scenario1");

      controller.scenario1(eventStream);

      // Wait for the first message
      const result = await new Promise((resolve) => {
        eventStream.on("data", resolve);
      });

      expect(result).toEqual("event: event\ndata: " + JSON.stringify(new Date()) + "\n\n");

      // stop the interval
      eventStream.end();
    });
  });

  describe("Scenario2 - Boolean", () => {
    it("should pass the new EventStreamContext to function and process message", async () => {
      const {controller, eventStream} = await getControllerFixture("scenario2");

      controller.scenario2(eventStream);

      // Wait for the first message
      const result = await new Promise((resolve) => {
        eventStream.on("data", resolve);
      });

      expect(result).toEqual("event: event\ndata: false\n\n");

      // stop the interval
      eventStream.end();
    });
  });

  describe("Scenario3 - Number", () => {
    it("should pass the new EventStreamContext to function and process message", async () => {
      const {controller, eventStream} = await getControllerFixture("scenario3");

      controller.scenario3(eventStream);

      // Wait for the first message
      const result = await new Promise((resolve) => {
        eventStream.on("data", resolve);
      });

      expect(result).toEqual("event: event\ndata: 0\n\n");

      // stop the interval
      eventStream.end();
    });
  });

  describe("Scenario4 - Object", () => {
    it("should pass the new EventStreamContext to function and process message", async () => {
      const {controller, eventStream} = await getControllerFixture("scenario4");

      controller.scenario4(eventStream);

      // Wait for the first message
      const result = await new Promise((resolve) => {
        eventStream.on("data", resolve);
      });

      expect(result).toEqual(
        "event: event\ndata: " +
          JSON.stringify({
            date: "2025-01-01T00:00:00.000Z",
            message: "Hello"
          }) +
          "\n\n"
      );

      // stop the interval
      eventStream.end();
    });
  });

  describe("Scenario5 - Model", () => {
    it("should pass the new EventStreamContext to function and process message", async () => {
      const {controller, eventStream, $ctx} = await getControllerFixture("scenario5");

      controller.scenario5(eventStream, $ctx);

      // Wait for the first message
      const result = await new Promise((resolve) => {
        eventStream.on("data", resolve);
      });

      expect(result).toEqual(
        "event: event\ndata: " +
          JSON.stringify({
            id: "2025-01-01T00:00:00.000Z"
          }) +
          "\n\n"
      );

      // stop the interval
      eventStream.end();
    });
  });

  describe("Cleanup", () => {
    async function fixture() {
      const {eventStream, $ctx} = await getControllerFixture("scenario1");
      const res = $ctx.getRes();
      Object.assign(res, {writeHead: vi.fn(), end: vi.fn()});
      vi.spyOn($ctx.logger, "error");
      eventStream.writeHead();

      return {eventStream, $ctx, res};
    }

    it("should unsubscribe the observable when the client closes", async () => {
      const {eventStream, res} = await fixture();
      const subject = new Subject();

      eventStream.subscribe(subject);
      expect(subject.observed).toBe(true);

      res.emit("close");

      expect(subject.observed).toBe(false);
    });

    it("should end the response when the observable completes", async () => {
      const {eventStream, res} = await fixture();
      const subject = new Subject();

      eventStream.subscribe(subject);
      subject.complete();

      await vi.waitFor(() => expect(res.end).toHaveBeenCalled());
      expect(eventStream.isDone()).toBe(true);
    });

    it("should log and end the response when the observable errors", async () => {
      const {eventStream, $ctx, res} = await fixture();
      const subject = new Subject();
      const error = new Error("boom");

      eventStream.subscribe(subject);
      subject.error(error);

      expect($ctx.logger.error).toHaveBeenCalledWith({event: "SSE_ERROR", error});
      await vi.waitFor(() => expect(res.end).toHaveBeenCalled());
    });

    it("should remove the stream listener when the client closes", async () => {
      const {eventStream, res} = await fixture();
      const emitter = new EventEmitter();

      eventStream.stream(emitter);
      expect(emitter.listenerCount("data")).toBe(1);

      res.emit("close");

      expect(emitter.listenerCount("data")).toBe(0);
    });

    it("should end the response when the stream ends", async () => {
      const {eventStream, res} = await fixture();
      const emitter = new EventEmitter();

      eventStream.stream(emitter);
      emitter.emit("end");

      await vi.waitFor(() => expect(res.end).toHaveBeenCalled());
      expect(eventStream.isDone()).toBe(true);
    });

    it("should log and end the response when the stream errors", async () => {
      const {eventStream, $ctx, res} = await fixture();
      const emitter = new EventEmitter();
      const error = new Error("boom");

      eventStream.stream(emitter);
      emitter.emit("error", error);

      expect($ctx.logger.error).toHaveBeenCalledWith({event: "SSE_ERROR", error});
      await vi.waitFor(() => expect(res.end).toHaveBeenCalled());
    });

    it("should write a pending object event before ending the response", async () => {
      const {eventStream, res} = await fixture();
      const write = vi.spyOn(res, "write");
      const subject = new Subject();

      eventStream.subscribe(subject);
      subject.next({id: 1});
      subject.complete();

      await vi.waitFor(() => expect(res.end).toHaveBeenCalled());
      expect(write).toHaveBeenCalledWith('event: \ndata: {"id":1}\n\n');
      expect(write.mock.invocationCallOrder[0]).toBeLessThan((res.end as any).mock.invocationCallOrder[0]);
    });

    it("should remove every listener from a shared emitter when the client closes", async () => {
      const {eventStream, res} = await fixture();
      const emitter = new EventEmitter();
      const count = () => ["data", "error", "end"].map((name) => emitter.listenerCount(name));
      emitter.on("error", () => {});
      const baseline = count();

      eventStream.stream(emitter);
      res.emit("close");

      expect(count()).toEqual(baseline);
    });

    it("should serialize each object event when it is emitted", async () => {
      const {eventStream, res} = await fixture();
      const write = vi.spyOn(res, "write");
      const payload = {id: 1};

      eventStream.emit("event", payload);
      payload.id = 2;
      eventStream.emit("event", payload);
      eventStream.end();

      await vi.waitFor(() => expect(res.end).toHaveBeenCalled());
      expect(write.mock.calls).toEqual([['event: event\ndata: {"id":1}\n\n'], ['event: event\ndata: {"id":2}\n\n']]);
    });

    it("should write an earlier event before ending when a later transform rejects", async () => {
      const {eventStream, $ctx, res} = await fixture();
      const write = vi.spyOn(res, "write");
      const error = new Error("transform");
      let release!: (value: unknown) => void;
      vi.spyOn((eventStream as any).responseFilter, "transform")
        .mockImplementationOnce(() => new Promise((resolve) => (release = resolve)))
        .mockImplementationOnce(() => Promise.reject(error));

      eventStream.emit("event", {id: 1});
      eventStream.emit("event", {id: 2});
      eventStream.end();
      await new Promise((resolve) => setTimeout(resolve, 10));
      release({id: 1});

      await vi.waitFor(() => expect(res.end).toHaveBeenCalled());
      expect(write).toHaveBeenCalledWith('event: event\ndata: {"id":1}\n\n');
      expect(write.mock.invocationCallOrder[0]).toBeLessThan((res.end as any).mock.invocationCallOrder[0]);
      expect($ctx.logger.error).toHaveBeenCalledWith({event: "SSE_ERROR", error});
    });

    it("should log an error raised while destroying the handler stream", async () => {
      const {eventStream, $ctx, res} = await fixture();
      const error = new Error("cursor");
      const readable = new Readable({
        read() {},
        destroy(_err, cb) {
          cb(error);
        }
      });
      $ctx.set("EventStreamContext", eventStream);
      const interceptor = await PlatformTest.invoke<EventStreamInterceptor>(EventStreamInterceptor);

      await runInContext($ctx, () => interceptor.intercept({next: () => readable} as any));
      res.emit("close");

      await vi.waitFor(() => expect($ctx.logger.error).toHaveBeenCalledWith({event: "SSE_ERROR", error}));
    });

    it("should destroy the stream returned by the handler when the client closes", async () => {
      const {eventStream, $ctx, res} = await fixture();
      const readable = new Readable({read() {}});
      $ctx.set("EventStreamContext", eventStream);
      const interceptor = await PlatformTest.invoke<EventStreamInterceptor>(EventStreamInterceptor);

      await runInContext($ctx, () => interceptor.intercept({next: () => readable} as any));
      res.emit("close");

      expect(readable.destroyed).toBe(true);
    });
  });
});
