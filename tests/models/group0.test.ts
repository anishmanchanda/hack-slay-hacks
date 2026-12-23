import { expect, it } from "vitest";
import { LANGUAGES } from "../../src/core/languages.ts";
import { reproduce, TESTED } from "./reproduce.ts";

reproduce(TESTED[0]);

it("no language is left out", () => expect(TESTED.flat().sort()).toEqual(LANGUAGES.map((l) => l.code).sort()));
