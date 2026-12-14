import {DIContext, inject, injectable, injector, localsContainer, ProviderScope} from "../../common/index.js";
import {runInContext} from "../utils/asyncHookContext.js";

describe("inject() (browser)", () => {
  it("should resolve a REQUEST-scoped provider in the container of the current context", async () => {
    class B {}
    injectable(B).scope(ProviderScope.REQUEST);

    const ctx = new DIContext({id: "id", injector: injector(), logger: injector().logger, maxStackSize: 0});
    const b = await runInContext(ctx, () => inject(B));

    expect(ctx.container.get(B)).toBe(b);
    expect(localsContainer().has(B)).toBe(false);
  });
});
