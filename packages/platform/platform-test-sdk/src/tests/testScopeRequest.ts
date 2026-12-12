import {Controller, inject, ProviderScope, Scope, Service} from "@tsed/di";
import {afterAll, beforeAll, describe, expect, it} from "vitest";
import {Get} from "@tsed/schema";
import {PathParams} from "@tsed/platform-params";
import {PlatformTest} from "@tsed/platform-http/testing";
import {PlatformTestingSdkOpts} from "../interfaces/index.js";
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

export function testScopeRequest(options: PlatformTestingSdkOpts) {
  let request: SuperTest.Agent;

  beforeAll(
    PlatformTest.bootstrap(options.server, {
      ...options,
      mount: {
        "/rest": [ScopeRequestCtrl, ScopeRequestInjectCtrl]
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
}
