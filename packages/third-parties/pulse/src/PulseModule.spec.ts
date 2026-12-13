import {DIContext, Inject, Injectable, ProviderScope, Scope, destroyInjector, getContext, injector} from "@tsed/di";
import {$asyncEmit} from "@tsed/hooks";
import {Define} from "./decorators/define.js";
import {Every} from "./decorators/every.js";
import type {Job} from "@pulsecron/pulse";
import {JobsController} from "./decorators/pulse.js";
import {PlatformTest} from "@tsed/platform-http/testing";
import {PulseModule} from "./services/PulseService.js";

vi.mock("@pulsecron/pulse", () => {
  return {
    Pulse: class {
      close = vi.fn();
      stop = vi.fn();
      drain = vi.fn();
      define = vi.fn();
      every = vi.fn();
      schedule = vi.fn();
      now = vi.fn();
      create = vi.fn().mockReturnValue({
        repeatEvery: vi.fn().mockReturnThis(),
        save: vi.fn()
      });
      start = vi.fn();
      on = vi.fn();
      cancel = vi.fn();
    }
  };
});

@JobsController({namespace: "test-nsp"})
class CustomCampaign {
  @Inject()
  pulse: PulseModule;

  job: Job;

  $beforePulseStart() {
    this.job = this.pulse.create("customName2", {
      locale: "fr-FR"
    });
  }

  $afterPulseStart() {
    return this.job.repeatEvery("1 week").save();
  }

  @Every("60 seconds")
  test(job: Job) {
    // test
    return "hello " + job.attrs.name;
  }

  @Define({name: "customName"})
  test2(job: Job) {
    // test
    return "hello " + job.attrs.name;
  }

  @Define({name: "customName2"})
  test3() {
    // test
  }
}

@JobsController({namespace: "test-nsp-2"})
class CustomCampaign2 {
  @Define({name: "customName"})
  test(job: Job) {
    // test
    return "hello " + job.attrs.name;
  }
}

@JobsController({namespace: "test-nsp-3"})
class CustomCampaign3 {}

@Injectable()
@Scope(ProviderScope.REQUEST)
class JobScopedService {
  static seenJob: unknown;

  $onDestroy() {
    JobScopedService.seenJob = getContext()?.get("job");
  }
}

describe("PulseModule", () => {
  describe("when pulse is enabled", () => {
    beforeEach(() =>
      PlatformTest.create({
        pulse: {
          enabled: true
        }
      })
    );
    afterEach(() => {
      vi.restoreAllMocks();
      return PlatformTest.reset();
    });

    describe("$afterListen()", () => {
      it("should load all jobs", async () => {
        const pulseModule = PlatformTest.get<any>(PulseModule)!;
        const campaign = PlatformTest.get<CustomCampaign>(CustomCampaign)!;

        await $asyncEmit("$afterListen");

        expect((pulseModule as any).$define).toHaveBeenCalledWith("test-nsp.test", expect.any(Function), {});
        expect(pulseModule.every).toHaveBeenCalledWith("60 seconds", "test-nsp.test", {}, {});
        expect(pulseModule.start).toHaveBeenCalledWith();
        expect(pulseModule.create).toHaveBeenCalledWith("customName2", {locale: "fr-FR"});

        expect(campaign.job.repeatEvery).toHaveBeenCalledWith("1 week");
        expect(campaign.job.save).toHaveBeenCalledWith();

        const result = await (pulseModule as any).$define.mock.calls[0][1]({
          attrs: {
            name: "test-nsp.test"
          }
        });

        expect(result).toEqual("hello test-nsp.test");
      });
    });

    describe("define()", () => {
      it("should destroy the job context after the job, also when it fails", async () => {
        const pulseModule = PlatformTest.get<any>(PulseModule)!;
        const destroy = vi.spyOn(DIContext.prototype, "destroy");

        pulseModule.define("ok", () => "done");
        pulseModule.define("ko", () => {
          throw new Error("job failed");
        });

        const [, ok] = pulseModule.$define.mock.calls.find(([name]: any) => name === "ok");
        const [, ko] = pulseModule.$define.mock.calls.find(([name]: any) => name === "ko");

        expect(await ok({attrs: {}})).toEqual("done");
        expect(destroy).toHaveBeenCalledTimes(1);

        await expect(ko({attrs: {}})).rejects.toThrow("job failed");
        expect(destroy).toHaveBeenCalledTimes(2);
      });

      it("should run request-scoped $onDestroy inside the job context", async () => {
        const pulseModule = PlatformTest.get<any>(PulseModule)!;
        const job = {attrs: {}};

        pulseModule.define("scoped", () => injector().invoke(JobScopedService, {locals: getContext()!.container}));
        const [, scoped] = pulseModule.$define.mock.calls.find(([name]: any) => name === "scoped");

        await scoped(job);

        expect(JobScopedService.seenJob).toBe(job);
      });

      it("should keep the job error and log the destroy error when both fail", async () => {
        const pulseModule = PlatformTest.get<any>(PulseModule)!;
        const error = new Error("destroy failed");
        vi.spyOn(DIContext.prototype, "destroy").mockRejectedValue(error);
        vi.spyOn(PlatformTest.injector.logger, "error").mockReturnValue(undefined as any);

        pulseModule.define("ko", () => {
          throw new Error("job failed");
        });
        const [, ko] = pulseModule.$define.mock.calls.find(([name]: any) => name === "ko");

        await expect(ko({attrs: {}})).rejects.toThrow("job failed");
        expect(PlatformTest.injector.logger.error).toHaveBeenCalledWith({event: "PULSE_JOB_ERROR", error});
      });
    });

    describe("$onDestroy()", () => {
      it("should close pulse", async () => {
        const pulseModule = PlatformTest.get<any>(PulseModule)!;

        await destroyInjector();

        expect(pulseModule.stop).toHaveBeenCalledWith();
        expect(pulseModule.close).toHaveBeenCalledWith({force: true});
      });
    });

    describe("cancel()", () => {
      it("should call pulse.cancel", async () => {
        const pulseModule = PlatformTest.get<any>(PulseModule)!;
        pulseModule.cancel = vi.fn().mockResolvedValue(42);

        const result = await pulseModule.cancel({});

        expect(pulseModule.cancel).toHaveBeenCalledWith({});
        expect(result).toEqual(42);
      });
    });
    describe("on()", () => {
      it("should call pulse.on", () => {
        const pulseModule = PlatformTest.get<any>(PulseModule)!;
        const listener = vi.fn();

        pulseModule.on("fail", listener);

        expect(pulseModule.on).toHaveBeenCalledWith("fail", listener);
      });
    });
  });
  describe("when pulse is enabled and drainJobsBeforeClose = true", () => {
    beforeEach(() =>
      PlatformTest.create({
        pulse: {
          enabled: true,
          drainJobsBeforeClose: true
        }
      })
    );
    afterEach(() => PlatformTest.reset());
    describe("$onDestroy()", () => {
      it("should close pulse", async () => {
        const pulseModule = PlatformTest.get<any>(PulseModule)!;

        await destroyInjector();

        expect(pulseModule.drain).toHaveBeenCalledWith();
        expect(pulseModule.close).toHaveBeenCalledWith({force: true});
      });
    });
  });
  describe("when pulse is enabled but disableJobProcessing = true", () => {
    beforeEach(() =>
      PlatformTest.create({
        pulse: {
          enabled: true,
          disableJobProcessing: true
        }
      })
    );
    afterEach(() => PlatformTest.reset());

    describe("$afterListen()", () => {
      it("should load all jobs", async () => {
        const pulseModule = PlatformTest.get<any>(PulseModule)!;
        const campaign = PlatformTest.get<CustomCampaign>(CustomCampaign)!;

        await $asyncEmit("$afterListen");

        expect((pulseModule as any).$define).not.toHaveBeenCalled();
        expect(pulseModule.every).not.toHaveBeenCalled();
        expect(pulseModule.start).toHaveBeenCalledWith();
        expect(pulseModule.create).not.toHaveBeenCalled();

        expect(campaign.job).toBeUndefined();
      });
    });
  });

  describe("when pulse is disabled", () => {
    beforeEach(() =>
      PlatformTest.create({
        pulse: {
          enabled: false
        }
      })
    );
    afterEach(() => PlatformTest.reset());

    describe("$afterListen()", () => {
      it("should load all jobs", async () => {
        const pulseModule = PlatformTest.get<any>(PulseModule)!;
        const campaign = PlatformTest.get<CustomCampaign>(CustomCampaign)!;

        await $asyncEmit("$afterListen");

        expect((pulseModule as any).$define).toBeDefined();

        expect(campaign.job).toBeUndefined();
      });
    });
  });
});
