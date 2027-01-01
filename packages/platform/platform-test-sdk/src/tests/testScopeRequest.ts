import {Controller, inject, ProviderScope, Scope, Service} from "@tsed/di";
import {afterAll, beforeAll, beforeEach, describe, expect, it, vi} from "vitest";
import {Get} from "@tsed/schema";
import {PathParams} from "@tsed/platform-params";
import {PlatformTest} from "@tsed/platform-http/testing";
import {PlatformTestingSdkOpts} from "../interfaces/index.js";
import http from "node:http";
import type {AddressInfo} from "node:net";
import SuperTest from "supertest";

@Service()
@Scope(ProviderScope.REQUEST)
export class ScopeRequestService {
  user!: string;
}

@Controller("/scopes-request")
@Scope(ProviderScope.REQUEST)
export class ScopeRequestCtrl {
  userId!: string | null;

  constructor(public scopeRequestService: ScopeRequestService) {}

  $onDestroy() {
    this.userId = null;
  }

  @Get("/:id")
  testPerRequest(@PathParams("id") userId: string): Promise<any> {
    this.scopeRequestService.user = userId;
    this.userId = userId;

    return new Promise((resolve, reject) => {
      if (userId === "0") {
        setTimeout(() => {
          resolve({userId, idSrv: this.scopeRequestService.user, idCtrl: this.userId});
        }, 500);
      }

      if (userId === "1") {
        setTimeout(() => {
          resolve({userId, idSrv: this.scopeRequestService.user, idCtrl: this.userId});
        }, 300);
      }

      if (userId === "2") {
        setTimeout(() => {
          resolve({userId, idSrv: this.scopeRequestService.user, idCtrl: this.userId});
        }, 150);
      }
    });
  }
}

@Controller("/scopes-request-inject")
@Scope(ProviderScope.REQUEST)
export class ScopeRequestInjectCtrl {
  scopeRequestService = inject(ScopeRequestService);

  @Get("/:id")
  async get(@PathParams("id") userId: string) {
    this.scopeRequestService.user = userId;

    await new Promise((resolve) => setTimeout(resolve, userId === "0" ? 100 : 10));

    return {userId, idSrv: this.scopeRequestService.user};
  }
}

const abortState = {
  onResponseUrls: [] as string[],
  onDestroyIds: [] as string[],
  onEntered: null as (() => void) | null,
  waitForRelease: null as Promise<void> | null
};

@Service()
export class AbortedRequestObserver {
  $onResponse($ctx: any) {
    if ($ctx.request?.url?.startsWith("/rest/scopes-abort/")) {
      abortState.onResponseUrls.push($ctx.request.url);
    }
  }
}

@Service()
@Scope(ProviderScope.REQUEST)
export class AbortedRequestService {
  id?: string;

  $onDestroy() {
    if (this.id) {
      abortState.onDestroyIds.push(this.id);
    }
  }
}

@Controller("/scopes-abort")
@Scope(ProviderScope.REQUEST)
export class AbortedRequestCtrl {
  constructor(
    public abortedRequestService: AbortedRequestService,
    public observer: AbortedRequestObserver
  ) {}

  @Get("/:id")
  async get(@PathParams("id") id: string) {
    this.abortedRequestService.id = id;
    abortState.onEntered?.();

    if (abortState.waitForRelease) {
      await abortState.waitForRelease;
    }

    return {id};
  }
}

export function testScopeRequest(options: PlatformTestingSdkOpts) {
  let request: SuperTest.Agent;

  beforeAll(
    PlatformTest.bootstrap(options.server, {
      ...options,
      mount: {
        "/rest": [ScopeRequestCtrl, ScopeRequestInjectCtrl, AbortedRequestCtrl]
      }
    })
  );
  beforeAll(() => {
    request = SuperTest(PlatformTest.callback());
  });
  afterAll(PlatformTest.reset);

  describe("GET /rest/scopes-request/:id", () => {
    const send = (id: string) =>
      new Promise((resolve, reject) => {
        request
          .get(`/rest/scopes-request/${id}`)
          .expect(200)
          .end((err: any, response: any) => {
            if (err) {
              reject(err);
            } else {
              resolve({id, ...JSON.parse(response.text)});
            }
          });
      });

    it("should respond with the right userId per request", () => {
      const promises = [];

      promises.push(send("0"));
      promises.push(send("1"));
      promises.push(send("2"));

      return Promise.all(promises).then((responses) => {
        expect(responses).toEqual([
          {
            id: "0",
            idCtrl: "0",
            idSrv: "0",
            userId: "0"
          },
          {
            id: "1",
            idCtrl: "1",
            idSrv: "1",
            userId: "1"
          },
          {
            id: "2",
            idCtrl: "2",
            idSrv: "2",
            userId: "2"
          }
        ]);
      });
    });
  });
  describe("GET /rest/scopes-request-inject/:id", () => {
    it("should give its own REQUEST-scoped service to each request when the controller uses inject()", async () => {
      const responses = await Promise.all(["0", "1", "2"].map((id) => request.get(`/rest/scopes-request-inject/${id}`).expect(200)));

      expect(responses.map((response) => response.body)).toEqual([
        {userId: "0", idSrv: "0"},
        {userId: "1", idSrv: "1"},
        {userId: "2", idSrv: "2"}
      ]);
    });
  });

  describe("GET /rest/scopes-abort/:id", () => {
    beforeEach(() => {
      abortState.onResponseUrls = [];
      abortState.onDestroyIds = [];
      abortState.onEntered = null;
      abortState.waitForRelease = null;
    });

    it("should call $onResponse and $onDestroy once on a normal request", async () => {
      await request.get("/rest/scopes-abort/normal").expect(200, {id: "normal"});

      await vi.waitFor(() => {
        expect(abortState.onResponseUrls).toEqual(["/rest/scopes-abort/normal"]);
        expect(abortState.onDestroyIds).toEqual(["normal"]);
      });

      await new Promise((resolve) => setTimeout(resolve, 30));

      expect(abortState.onResponseUrls).toEqual(["/rest/scopes-abort/normal"]);
      expect(abortState.onDestroyIds).toEqual(["normal"]);
    });

    it("should call $onResponse and $onDestroy once when the client aborts a slow request", async () => {
      let resolveEntered!: () => void;
      const entered = new Promise<void>((resolve) => {
        resolveEntered = resolve;
      });
      let resolveRelease!: () => void;
      abortState.onEntered = resolveEntered;
      abortState.waitForRelease = new Promise<void>((resolve) => {
        resolveRelease = resolve;
      });

      const server = http.createServer(PlatformTest.callback());
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));

      try {
        const {port} = server.address() as AddressInfo;
        const clientReq = http.get({
          host: "127.0.0.1",
          port,
          path: "/rest/scopes-abort/aborted",
          agent: false
        });
        const closed = new Promise<void>((resolve) => clientReq.once("close", () => resolve()));
        clientReq.on("error", () => {});

        await entered;
        clientReq.destroy();
        await closed;
        await new Promise((resolve) => setTimeout(resolve, 20));
        resolveRelease();

        await vi.waitFor(() => {
          expect(abortState.onResponseUrls).toEqual(["/rest/scopes-abort/aborted"]);
          expect(abortState.onDestroyIds).toEqual(["aborted"]);
        });

        await new Promise((resolve) => setTimeout(resolve, 30));

        expect(abortState.onResponseUrls).toEqual(["/rest/scopes-abort/aborted"]);
        expect(abortState.onDestroyIds).toEqual(["aborted"]);
      } finally {
        resolveRelease?.();
        server.closeAllConnections?.();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  });
}
