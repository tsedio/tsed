import {DIContext, inject, injectable, injector, localsContainer, ProviderScope} from "../../common/index.js";
import {runInContext} from "../utils/asyncHookContext.js";

describe("inject() (browser)", () => {
  it("should use the global locals inside a context, the request context hook being unset", async () => {
    class B {}
    injectable(B).scope(ProviderScope.REQUEST);

    const ctx = new DIContext({id: "id", injector: injector(), logger: injector().logger, maxStackSize: 0});
    const b = await runInContext(ctx, () => inject(B));

    expect(localsContainer().get(B)).toBe(b);
    expect(ctx.container.has(B)).toBe(false);
  });
});
