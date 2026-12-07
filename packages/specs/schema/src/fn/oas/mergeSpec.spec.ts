import {OpenSpec2, OpenSpec3} from "@tsed/openspec";
import {Ajv} from "ajv";
import {mergeSpec} from "./mergeSpec.js";

describe("mergeSpec", () => {
  describe("security", () => {
    it("should merge spec", () => {
      const spec1: OpenSpec2 = {
        swagger: "2.0",
        paths: {
          "/get": {
            get: {
              operationId: "id",
              security: [
                {
                  openid: ["profile", "email"]
                },
                {
                  ga: ["profile", "email"]
                }
              ],
              responses: {}
            }
          }
        }
      };

      const spec2: OpenSpec2 = {
        swagger: "2.0",
        paths: {
          "/get": {
            get: {
              operationId: "id",
              security: [
                {
                  fb: ["profile", "email"],
                  openid: ["profile", "email"]
                },
                {
                  ga: ["profile", "email", "custom"]
                }
              ],
              responses: {}
            }
          }
        }
      };

      expect(mergeSpec(spec1, spec2)).toEqual({
        paths: {
          "/get": {
            get: {
              operationId: "id",
              responses: {},
              security: [
                {
                  fb: ["profile", "email"],
                  openid: ["profile", "email"]
                },
                {
                  ga: ["profile", "email", "custom"]
                }
              ]
            }
          }
        },
        swagger: "2.0"
      });
    });
  });
  describe("allOf", () => {
    it("should merge spec by type", () => {
      const spec1: OpenSpec2 = {
        swagger: "2.0",
        paths: {
          "/get": {
            get: {
              operationId: "id",
              responses: {
                "200": {
                  description: "description",
                  schema: {
                    type: "object",
                    properties: {
                      test: {
                        allOf: [
                          {
                            type: "string"
                          },
                          {
                            type: "number"
                          }
                        ]
                      }
                    }
                  }
                }
              }
            }
          }
        }
      };

      const spec2: OpenSpec2 = {
        swagger: "2.0",
        paths: {
          "/get": {
            get: {
              operationId: "id",
              responses: {
                "200": {
                  description: "description",
                  schema: {
                    type: "object",
                    properties: {
                      test: {
                        allOf: [
                          {
                            type: "string"
                          },
                          {
                            type: "number",
                            minimum: 1
                          },
                          {
                            type: "boolean"
                          }
                        ]
                      }
                    }
                  }
                }
              }
            }
          }
        }
      };

      expect(mergeSpec(spec1, spec2)).toEqual({
        paths: {
          "/get": {
            get: {
              operationId: "id",
              responses: {
                "200": {
                  description: "description",
                  schema: {
                    properties: {
                      test: {
                        allOf: [
                          {
                            type: "string"
                          },
                          {
                            minimum: 1,
                            type: "number"
                          },
                          {
                            type: "boolean"
                          }
                        ]
                      }
                    },
                    type: "object"
                  }
                }
              }
            }
          }
        },
        swagger: "2.0"
      });
    });
    it("should merge spec by $ref", () => {
      const spec1: OpenSpec2 = {
        swagger: "2.0",
        paths: {
          "/get": {
            get: {
              operationId: "id",
              responses: {
                "200": {
                  description: "description",
                  schema: {
                    type: "object",
                    properties: {
                      test: {
                        allOf: [
                          {
                            $ref: "#/definitions/MyClass1"
                          },
                          {
                            $ref: "#/definitions/MyClass2"
                          }
                        ]
                      }
                    }
                  }
                }
              }
            }
          }
        }
      };
      const spec2: OpenSpec2 = {
        swagger: "2.0",
        paths: {
          "/get": {
            get: {
              operationId: "id",
              responses: {
                "200": {
                  description: "description",
                  schema: {
                    type: "object",
                    properties: {
                      test: {
                        allOf: [
                          {
                            type: "string"
                          },
                          {
                            type: "number",
                            minimum: 1
                          },
                          {
                            $ref: "#/definitions/MyClass2"
                          }
                        ]
                      }
                    }
                  }
                }
              }
            }
          }
        }
      };

      expect(mergeSpec(spec1, spec2)).toEqual({
        paths: {
          "/get": {
            get: {
              operationId: "id",
              responses: {
                "200": {
                  description: "description",
                  schema: {
                    properties: {
                      test: {
                        allOf: [
                          {
                            $ref: "#/definitions/MyClass1"
                          },
                          {
                            $ref: "#/definitions/MyClass2"
                          },
                          {
                            type: "string"
                          },
                          {
                            minimum: 1,
                            type: "number"
                          }
                        ]
                      }
                    },
                    type: "object"
                  }
                }
              }
            }
          }
        },
        swagger: "2.0"
      });
    });
    it("should preserve distinct same-type schemas when merging identical specs", () => {
      const createSpec = (): OpenSpec3 => ({
        openapi: "3.0.1",
        info: {
          title: "title",
          version: "1.0.0"
        },
        paths: {},
        components: {
          schemas: {
            PatternModel: {
              type: "object",
              properties: {
                code: {
                  allOf: [
                    {type: "string", pattern: "^a"},
                    {type: "string", pattern: "z$"}
                  ]
                }
              }
            }
          }
        }
      });

      expect(mergeSpec(createSpec(), createSpec())).toEqual({
        openapi: "3.0.1",
        info: {
          title: "title",
          version: "1.0.0"
        },
        paths: {},
        components: {
          schemas: {
            PatternModel: {
              type: "object",
              properties: {
                code: {
                  allOf: [
                    {type: "string", pattern: "^a"},
                    {type: "string", pattern: "z$"}
                  ]
                }
              }
            }
          }
        }
      });
    });
    it("should preserve distinct array-valued type constraints across separate specs and deduplicate identical ones", () => {
      const spec1 = {
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            PatternModel: {
              type: "object",
              properties: {
                code: {
                  allOf: [{type: ["string", "null"], pattern: "^a"}]
                }
              }
            }
          }
        }
      };

      const spec2 = {
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            PatternModel: {
              type: "object",
              properties: {
                code: {
                  allOf: [
                    {type: ["string", "null"], pattern: "^a"},
                    {type: ["string", "null"], pattern: "z$"}
                  ]
                }
              }
            }
          }
        }
      };

      expect(mergeSpec<any>(spec1, spec2)).toEqual({
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            PatternModel: {
              type: "object",
              properties: {
                code: {
                  allOf: [
                    {type: ["string", "null"], pattern: "^a"},
                    {type: ["string", "null"], pattern: "z$"}
                  ]
                }
              }
            }
          }
        }
      });
    });
  });
  describe("anyOf", () => {
    it("should preserve distinct same-type primitive schemas when merging identical specs", () => {
      const createSpec = (): OpenSpec3 => ({
        openapi: "3.0.1",
        info: {
          title: "title",
          version: "1.0.0"
        },
        paths: {},
        components: {
          schemas: {
            Contact: {
              type: "object",
              properties: {
                email: {
                  anyOf: [
                    {type: "string", format: "email"},
                    {type: "string", enum: [""]}
                  ]
                },
                score: {
                  anyOf: [
                    {type: "number", minimum: 10},
                    {type: "number", maximum: 5}
                  ]
                }
              }
            }
          }
        }
      });

      expect(mergeSpec(createSpec(), createSpec())).toEqual({
        openapi: "3.0.1",
        info: {
          title: "title",
          version: "1.0.0"
        },
        paths: {},
        components: {
          schemas: {
            Contact: {
              type: "object",
              properties: {
                email: {
                  anyOf: [
                    {type: "string", format: "email"},
                    {type: "string", enum: [""]}
                  ]
                },
                score: {
                  anyOf: [
                    {type: "number", minimum: 10},
                    {type: "number", maximum: 5}
                  ]
                }
              }
            }
          }
        }
      });
    });
    it("should preserve distinct same-type primitive schemas when merging distinct specs", () => {
      const spec1: OpenSpec3 = {
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            Contact: {
              type: "object",
              properties: {
                email: {
                  anyOf: [{type: "string", format: "email"}]
                },
                score: {
                  anyOf: [{type: "number", minimum: 10}]
                }
              }
            }
          }
        }
      };

      const spec2: OpenSpec3 = {
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            Contact: {
              type: "object",
              properties: {
                email: {
                  anyOf: [{type: "string", enum: [""]}]
                },
                score: {
                  anyOf: [{type: "number", maximum: 5}]
                }
              }
            }
          }
        }
      };

      expect(mergeSpec(spec1, spec2)).toEqual({
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            Contact: {
              type: "object",
              properties: {
                email: {
                  anyOf: [
                    {type: "string", format: "email"},
                    {type: "string", enum: [""]}
                  ]
                },
                score: {
                  anyOf: [
                    {type: "number", minimum: 10},
                    {type: "number", maximum: 5}
                  ]
                }
              }
            }
          }
        }
      });
    });
    it("should preserve distinct inline object schemas", () => {
      const createSpec = (): OpenSpec3 => ({
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            Payload: {
              anyOf: [
                {type: "object", properties: {a: {type: "string"}}, required: ["a"]},
                {type: "object", properties: {b: {type: "number"}}, required: ["b"]}
              ]
            }
          }
        }
      });

      expect(mergeSpec(createSpec(), createSpec())).toEqual(createSpec());
    });
    it("should deduplicate array items regardless of key insertion order and preserve distinct items", () => {
      const spec1: OpenSpec3 = {
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            UnionArray: {
              anyOf: [
                {type: "array", items: {type: "string", format: "email"}},
                {type: "array", items: {type: "number"}}
              ]
            }
          }
        }
      };

      const spec2: OpenSpec3 = {
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            UnionArray: {
              anyOf: [
                {type: "array", items: {format: "email", type: "string"}},
                {type: "array", items: {type: "boolean"}}
              ]
            }
          }
        }
      };

      expect(mergeSpec(spec1, spec2)).toEqual({
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            UnionArray: {
              anyOf: [
                {type: "array", items: {type: "string", format: "email"}},
                {type: "array", items: {type: "number"}},
                {type: "array", items: {type: "boolean"}}
              ]
            }
          }
        }
      });
    });
    it("should deduplicate equal schemas without type or $ref and preserve distinct ones", () => {
      const spec1 = {
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            Mixed: {
              anyOf: [{nullable: true}, {const: "x"}, {enum: ["a", "b"]}]
            }
          }
        }
      };

      const spec2 = {
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            Mixed: {
              anyOf: [{nullable: true}, {const: "x"}, {const: "y"}, {enum: ["a", "b"]}, {enum: ["c", "d"]}]
            }
          }
        }
      };

      expect(mergeSpec<any>(spec1, spec2)).toEqual({
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            Mixed: {
              anyOf: [{nullable: true}, {const: "x"}, {enum: ["a", "b"]}, {const: "y"}, {enum: ["c", "d"]}]
            }
          }
        }
      });
    });
    it("should deduplicate equal OpenAPI 3.1 type arrays and preserve distinct ones", () => {
      const spec1 = {
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            NullableUnion: {
              anyOf: [{type: ["string", "null"]}]
            }
          }
        }
      };

      const spec2 = {
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            NullableUnion: {
              anyOf: [{type: ["string", "null"]}, {type: ["number", "null"]}]
            }
          }
        }
      };

      expect(mergeSpec<any>(spec1, spec2)).toEqual({
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            NullableUnion: {
              anyOf: [{type: ["string", "null"]}, {type: ["number", "null"]}]
            }
          }
        }
      });
    });
    it("should deduplicate identical $ref objects and preserve $ref objects with differing sibling keywords", () => {
      const spec1 = {
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            RefUnion: {
              anyOf: [{$ref: "#/components/schemas/User", description: "Primary"}]
            }
          }
        }
      };

      const spec2 = {
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            RefUnion: {
              anyOf: [
                {$ref: "#/components/schemas/User", description: "Primary"},
                {$ref: "#/components/schemas/User", description: "Secondary"}
              ]
            }
          }
        }
      };

      expect(mergeSpec<any>(spec1, spec2)).toEqual({
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            RefUnion: {
              anyOf: [
                {$ref: "#/components/schemas/User", description: "Primary"},
                {$ref: "#/components/schemas/User", description: "Secondary"}
              ]
            }
          }
        }
      });
    });
    it("should handle boolean schemas without throwing and deduplicate or preserve them", () => {
      const spec1 = {
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            BoolUnion: {
              anyOf: [true, false]
            }
          }
        }
      };

      const spec2 = {
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            BoolUnion: {
              anyOf: [true, false, {type: "string"}]
            }
          }
        }
      };

      expect(mergeSpec<any>(spec1, spec2)).toEqual({
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            BoolUnion: {
              anyOf: [true, false, {type: "string"}]
            }
          }
        }
      });
    });
    it("should preserve RegExp properties without throwing when merging anyOf and oneOf schemas", () => {
      const spec1 = {
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            RegexUnion: {
              anyOf: [{xPattern: /abc/gi}],
              oneOf: [{xPattern: /abc/gi}]
            }
          }
        }
      };

      const spec2 = {
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            RegexUnion: {
              anyOf: [{xPattern: /abc/gi}, {xPattern: /abc/g}],
              oneOf: [{xPattern: /abc/gi}, {xPattern: /abc/g}]
            }
          }
        }
      };

      const merged = mergeSpec<any>(spec1, spec2);
      const anyOf = merged.components.schemas.RegexUnion.anyOf;
      const oneOf = merged.components.schemas.RegexUnion.oneOf;

      expect(anyOf).toHaveLength(2);
      expect(anyOf[0].xPattern).toBeInstanceOf(RegExp);
      expect(anyOf[0].xPattern.source).toBe("abc");
      expect(anyOf[0].xPattern.flags).toBe("gi");
      expect(anyOf[1].xPattern).toBeInstanceOf(RegExp);
      expect(anyOf[1].xPattern.source).toBe("abc");
      expect(anyOf[1].xPattern.flags).toBe("g");

      expect(oneOf).toHaveLength(2);
      expect(oneOf[0].xPattern).toBeInstanceOf(RegExp);
      expect(oneOf[0].xPattern.source).toBe("abc");
      expect(oneOf[0].xPattern.flags).toBe("gi");
      expect(oneOf[1].xPattern).toBeInstanceOf(RegExp);
      expect(oneOf[1].xPattern.source).toBe("abc");
      expect(oneOf[1].xPattern.flags).toBe("g");
    });
  });
  describe("oneOf", () => {
    it("should merge spec", () => {
      const spec1: OpenSpec3 = {
        openapi: "3.0.1",
        info: {
          title: "title",
          version: "1.0.0",
          description: "description"
        },
        paths: {
          "/get": {
            get: {
              operationId: "id",
              parameters: [
                {
                  in: "query",
                  required: false,
                  name: "email",
                  schema: {
                    oneOf: [
                      {
                        $ref: "#/components/schemas/ContainsSearchableString"
                      },
                      {
                        $ref: "#/components/schemas/EqualsSearchableString"
                      }
                    ]
                  }
                }
              ],
              responses: {
                "206": {
                  content: {
                    "application/json": {
                      schema: {
                        $ref: "#/components/schemas/ContactQueryParams"
                      }
                    }
                  },
                  description: "Partial Content"
                }
              }
            }
          }
        }
      };

      const spec2: OpenSpec3 = {
        openapi: "3.0.1",
        info: {
          title: "title",
          version: "1.0.0",
          description: "description"
        },
        paths: {
          "/get": {
            get: {
              operationId: "id",
              parameters: [
                {
                  in: "query",
                  required: false,
                  name: "email",
                  schema: {
                    oneOf: [
                      {
                        $ref: "#/components/schemas/ContainsSearchableString"
                      },
                      {
                        $ref: "#/components/schemas/EqualsSearchableString"
                      }
                    ]
                  }
                }
              ],
              responses: {
                "206": {
                  content: {
                    "application/json": {
                      schema: {
                        $ref: "#/components/schemas/ContactQueryParams"
                      }
                    }
                  },
                  description: "Partial Content"
                }
              }
            }
          }
        }
      };

      expect(mergeSpec(spec1, spec2)).toEqual({
        openapi: "3.0.1",
        info: {
          title: "title",
          version: "1.0.0",
          description: "description"
        },
        paths: {
          "/get": {
            get: {
              operationId: "id",
              parameters: [
                {
                  in: "query",
                  required: false,
                  name: "email",
                  schema: {
                    oneOf: [
                      {
                        $ref: "#/components/schemas/ContainsSearchableString"
                      },
                      {
                        $ref: "#/components/schemas/EqualsSearchableString"
                      }
                    ]
                  }
                }
              ],
              responses: {
                "206": {
                  content: {
                    "application/json": {
                      schema: {
                        $ref: "#/components/schemas/ContactQueryParams"
                      }
                    }
                  },
                  description: "Partial Content"
                }
              }
            }
          }
        }
      });
    });
    it("should preserve distinct same-type primitive schemas when merging identical and distinct specs", () => {
      const spec1: OpenSpec3 = {
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            Code: {
              oneOf: [
                {type: "string", minLength: 5},
                {type: "number", minimum: 10}
              ]
            }
          }
        }
      };

      const spec2: OpenSpec3 = {
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            Code: {
              oneOf: [
                {type: "string", maxLength: 2},
                {type: "number", maximum: 5}
              ]
            }
          }
        }
      };

      const mergedDistinct = mergeSpec(spec1, spec2);
      expect(mergedDistinct).toEqual({
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            Code: {
              oneOf: [
                {type: "string", minLength: 5},
                {type: "number", minimum: 10},
                {type: "string", maxLength: 2},
                {type: "number", maximum: 5}
              ]
            }
          }
        }
      });

      expect(mergeSpec(mergedDistinct, structuredClone(mergedDistinct))).toEqual(mergedDistinct);
    });
    it("should deduplicate enum and required arrays regardless of element order in oneOf and anyOf", () => {
      const spec1: OpenSpec3 = {
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            EnumOneOf: {
              oneOf: [{type: "string", enum: ["a", "b"]}]
            },
            RequiredOneOf: {
              oneOf: [
                {
                  type: "object",
                  properties: {a: {type: "string"}, b: {type: "string"}},
                  required: ["a", "b"]
                }
              ]
            },
            RequiredAnyOf: {
              anyOf: [
                {
                  type: "object",
                  properties: {a: {type: "string"}, b: {type: "string"}},
                  required: ["a", "b"]
                }
              ]
            }
          }
        }
      };

      const spec2: OpenSpec3 = {
        openapi: "3.0.1",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            EnumOneOf: {
              oneOf: [{type: "string", enum: ["b", "a"]}]
            },
            RequiredOneOf: {
              oneOf: [
                {
                  type: "object",
                  properties: {a: {type: "string"}, b: {type: "string"}},
                  required: ["b", "a"]
                }
              ]
            },
            RequiredAnyOf: {
              anyOf: [
                {
                  type: "object",
                  properties: {a: {type: "string"}, b: {type: "string"}},
                  required: ["b", "a"]
                }
              ]
            }
          }
        }
      };

      const merged = mergeSpec(spec1, spec2);

      expect(merged).toEqual(spec1);

      const ajv = new Ajv({strict: false});
      const validateEnum = ajv.compile(merged.components!.schemas!.EnumOneOf as any);
      expect(validateEnum("a")).toBe(true);
      expect(validateEnum("c")).toBe(false);

      const validateRequired = ajv.compile(merged.components!.schemas!.RequiredOneOf as any);
      expect(validateRequired({a: "1", b: "2"})).toBe(true);
      expect(validateRequired({a: "1"})).toBe(false);
    });
    it("should preserve distinct reordered nested arrays inside literal JSON values while deduplicating schema-level enum, required, type, and property named const", () => {
      const spec1 = {
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            ConstLiteral: {
              anyOf: [{const: {type: ["a", "b"]}}],
              oneOf: [{const: {type: ["a", "b"]}}]
            },
            EnumLiteral: {
              anyOf: [{enum: [{type: ["a", "b"]}]}],
              oneOf: [{enum: [{type: ["a", "b"]}]}]
            },
            DefaultLiteral: {
              anyOf: [{default: {required: ["a", "b"]}}],
              oneOf: [{default: {required: ["a", "b"]}}]
            },
            ExamplesLiteral: {
              anyOf: [{examples: [{type: ["a", "b"]}]}],
              oneOf: [{examples: [{type: ["a", "b"]}]}]
            },
            TypeOrderInsensitive: {
              oneOf: [{type: ["string", "null"]}]
            },
            PropertyNamedConst: {
              oneOf: [
                {
                  type: "object",
                  properties: {
                    const: {type: "string", enum: ["a", "b"]}
                  }
                }
              ]
            }
          }
        }
      };

      const spec2 = {
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            ConstLiteral: {
              anyOf: [{const: {type: ["b", "a"]}}],
              oneOf: [{const: {type: ["b", "a"]}}]
            },
            EnumLiteral: {
              anyOf: [{enum: [{type: ["b", "a"]}]}],
              oneOf: [{enum: [{type: ["b", "a"]}]}]
            },
            DefaultLiteral: {
              anyOf: [{default: {required: ["b", "a"]}}],
              oneOf: [{default: {required: ["b", "a"]}}]
            },
            ExamplesLiteral: {
              anyOf: [{examples: [{type: ["b", "a"]}]}],
              oneOf: [{examples: [{type: ["b", "a"]}]}]
            },
            TypeOrderInsensitive: {
              oneOf: [{type: ["null", "string"]}]
            },
            PropertyNamedConst: {
              oneOf: [
                {
                  type: "object",
                  properties: {
                    const: {type: "string", enum: ["b", "a"]}
                  }
                }
              ]
            }
          }
        }
      };

      expect(mergeSpec<any>(spec1, spec2)).toEqual({
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        paths: {},
        components: {
          schemas: {
            ConstLiteral: {
              anyOf: [{const: {type: ["a", "b"]}}, {const: {type: ["b", "a"]}}],
              oneOf: [{const: {type: ["a", "b"]}}, {const: {type: ["b", "a"]}}]
            },
            EnumLiteral: {
              anyOf: [{enum: [{type: ["a", "b"]}]}, {enum: [{type: ["b", "a"]}]}],
              oneOf: [{enum: [{type: ["a", "b"]}]}, {enum: [{type: ["b", "a"]}]}]
            },
            DefaultLiteral: {
              anyOf: [{default: {required: ["a", "b"]}}, {default: {required: ["b", "a"]}}],
              oneOf: [{default: {required: ["a", "b"]}}, {default: {required: ["b", "a"]}}]
            },
            ExamplesLiteral: {
              anyOf: [{examples: [{type: ["a", "b"]}]}, {examples: [{type: ["b", "a"]}]}],
              oneOf: [{examples: [{type: ["a", "b"]}]}, {examples: [{type: ["b", "a"]}]}]
            },
            TypeOrderInsensitive: {
              oneOf: [{type: ["string", "null"]}]
            },
            PropertyNamedConst: {
              oneOf: [
                {
                  type: "object",
                  properties: {
                    const: {type: "string", enum: ["a", "b"]}
                  }
                }
              ]
            }
          }
        }
      });
    });
    it("should preserve distinct inline object schemas and deduplicate nullable, type arrays, key-reordered array items, $ref siblings, and booleans", () => {
      const spec1 = {
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            UnionModel: {
              oneOf: [
                {type: "object", properties: {a: {type: "string"}}, required: ["a"]},
                {type: "array", items: {type: "string", format: "email"}},
                {nullable: true},
                {const: "x"},
                {enum: ["a", "b"]},
                {type: ["string", "null"]},
                {$ref: "#/components/schemas/User", description: "Primary"},
                true,
                false
              ]
            }
          }
        }
      };

      const spec2 = {
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            UnionModel: {
              oneOf: [
                {type: "object", properties: {b: {type: "number"}}, required: ["b"]},
                {type: "array", items: {format: "email", type: "string"}},
                {nullable: true},
                {const: "x"},
                {const: "y"},
                {enum: ["a", "b"]},
                {type: ["string", "null"]},
                {type: ["number", "null"]},
                {$ref: "#/components/schemas/User", description: "Primary"},
                {$ref: "#/components/schemas/User", description: "Secondary"},
                true,
                false
              ]
            }
          }
        }
      };

      expect(mergeSpec<any>(spec1, spec2)).toEqual({
        openapi: "3.1.0",
        info: {title: "title", version: "1.0.0"},
        components: {
          schemas: {
            UnionModel: {
              oneOf: [
                {type: "object", properties: {a: {type: "string"}}, required: ["a"]},
                {type: "array", items: {type: "string", format: "email"}},
                {nullable: true},
                {const: "x"},
                {enum: ["a", "b"]},
                {type: ["string", "null"]},
                {$ref: "#/components/schemas/User", description: "Primary"},
                true,
                false,
                {type: "object", properties: {b: {type: "number"}}, required: ["b"]},
                {const: "y"},
                {type: ["number", "null"]},
                {$ref: "#/components/schemas/User", description: "Secondary"}
              ]
            }
          }
        }
      });
    });
  });
  describe("merge two specs", () => {
    it("should merge the spec", () => {
      const spec1 = {
        paths: {
          "/rest/api/1.0/test": {
            get: {
              operationId: "helloWorldControllerGet",
              responses: {"200": {description: "Success"}},
              parameters: [],
              tags: ["HelloWorldController"]
            }
          },
          "/rest/api/1.0/test/{id}": {
            get: {
              operationId: "helloWorldControllerGetById",
              responses: {"200": {description: "Success"}},
              parameters: [{in: "path", name: "id", required: true, schema: {type: "string"}}],
              tags: ["HelloWorldController"]
            }
          },
          "/rest/api/2.0/test": {
            get: {
              operationId: "helloWorldController2Get",
              responses: {"200": {description: "Success"}},
              parameters: [],
              tags: ["HelloWorldController2"]
            }
          },
          "/rest/api/2.0/test/{id}": {
            get: {
              operationId: "helloWorldController2GetById",
              responses: {"200": {description: "Success"}},
              parameters: [{in: "path", name: "id", required: true, schema: {type: "string"}}],
              tags: ["HelloWorldController2"]
            }
          }
        }
      };

      const spec2 = {
        paths: {
          "/rest/api/1.0/test": {
            get: {
              operationId: "helloWorldControllerGet",
              responses: {"200": {description: "Success"}},
              parameters: [],
              tags: ["HelloWorldController"]
            }
          },
          "/rest/api/1.0/test/{id}": {
            get: {
              operationId: "helloWorldControllerGetById",
              responses: {"200": {description: "Success"}},
              parameters: [{in: "path", name: "id", required: true, schema: {type: "string"}}],
              tags: ["HelloWorldController"]
            }
          },
          "/rest/api/2.0/test": {
            get: {
              operationId: "helloWorldController2Get",
              responses: {"200": {description: "Success"}},
              parameters: [],
              tags: ["HelloWorldController2"]
            }
          },
          "/rest/api/2.0/test/{id}": {
            get: {
              operationId: "helloWorldController2GetById",
              responses: {"200": {description: "Success"}},
              parameters: [{in: "path", name: "id", required: true, schema: {type: "string"}}],
              tags: ["HelloWorldController2"]
            }
          }
        }
      };

      const spec = mergeSpec(spec1, spec2);

      expect(spec).toEqual({
        paths: {
          "/rest/api/1.0/test": {
            get: {
              operationId: "helloWorldControllerGet",
              responses: {"200": {description: "Success"}},
              parameters: [],
              tags: ["HelloWorldController"]
            }
          },
          "/rest/api/1.0/test/{id}": {
            get: {
              operationId: "helloWorldControllerGetById",
              responses: {"200": {description: "Success"}},
              parameters: [{in: "path", name: "id", required: true, schema: {type: "string"}}],
              tags: ["HelloWorldController"]
            }
          },
          "/rest/api/2.0/test": {
            get: {
              operationId: "helloWorldController2Get",
              responses: {"200": {description: "Success"}},
              parameters: [],
              tags: ["HelloWorldController2"]
            }
          },
          "/rest/api/2.0/test/{id}": {
            get: {
              operationId: "helloWorldController2GetById",
              responses: {"200": {description: "Success"}},
              parameters: [{in: "path", name: "id", required: true, schema: {type: "string"}}],
              tags: ["HelloWorldController2"]
            }
          }
        }
      });
    });
  });
});
