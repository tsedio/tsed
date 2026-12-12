import {Controller, inject, Injectable, ProviderScope, Scope} from "@tsed/di";
import {Get, Returns} from "@tsed/schema";

import {HELLO} from "../fixtures.js";

@Injectable()
@Scope(ProviderScope.REQUEST)
export class ScopedService {
  value = HELLO;
}

// REQUEST scope: the controller and its service are built on every request (singletons are cached)
@Controller("/scoped")
@Scope(ProviderScope.REQUEST)
export class ScopedController {
  service = inject(ScopedService);

  @Get("/")
  @Returns(200, String)
  get() {
    return this.service.value;
  }
}
