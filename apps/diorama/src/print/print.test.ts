import { strFromU8, unzipSync } from "fflate";
import { beforeAll, describe, expect, it } from "vitest";
import type { ManifoldToplevel } from "manifold-3d";
import { directStory } from "../story/director.js";
import { LOOKS } from "../story/schema.js";
import { to3mf, toStl } from "./export.js";
import { DEFAULT_PRINT, buildFigurine, loadManifold } from "./figurine.js";

let wasm: ManifoldToplevel;
beforeAll(async () => {
  wasm = await loadManifold();
});

describe("figurines", () => {
  const story = directStory("a robot, a cat, a bunny, a bear, a fox, a wizard and a ghost");
  const everyone = ["robot cat bunny", "bear fox wizard", "ghost frog astronaut", "knight alien penguin", "kid snowman dragon", "nobody"].flatMap((p) => directStory(p).characters);

  it("are one watertight piece at the asked height, in every look, for every archetype", () => {
    for (const look of LOOKS)
      for (const character of everyone) {
        const fig = buildFigurine(wasm, character, look, DEFAULT_PRINT);
        const check = (id: string) => fig.checks.find((c) => c.id === id)!;
        expect(check("manifold").level, `${character.name} ${look}`).toBe("ok");
        expect(check("pieces").level, `${character.name} ${look}`).toBe("ok");
        expect(fig.size[2]).toBeCloseTo(DEFAULT_PRINT.heightMm, 0);
        expect(fig.volumeCm3).toBeGreaterThan(1);
        expect(Math.min(...Array.from(fig.mesh.positions).filter((_, i) => i % 3 === 2))).toBeCloseTo(0, 3);
      }
    }, 30000); // 90 figurines: slow on a busy machine

  it("warn about thin parts when printed small and stop warning when printed larger", () => {
    const wizard = story.characters.find((c) => c.body.hat === "wizard") ?? story.characters[0]!;
    const small = buildFigurine(wasm, wizard, "toon", { ...DEFAULT_PRINT, heightMm: 25 });
    expect(small.checks.find((c) => c.id === "walls")!.level).toBe("warn");
    const robot = story.characters[0]!;
    const big = buildFigurine(wasm, robot, "toon", { ...DEFAULT_PRINT, heightMm: 160 });
    expect(big.checks.find((c) => c.id === "walls")!.level).toBe("ok");
  });

  it("say when they do not fit the printer", () => {
    const fig = buildFigurine(wasm, story.characters[0]!, "clay", { ...DEFAULT_PRINT, heightMm: 300 });
    expect(fig.checks.find((c) => c.id === "bed")!.level).toBe("error");
  });

  it("paint each part in its own colour", () => {
    const fig = buildFigurine(wasm, story.characters[0]!, "toon");
    expect(new Set(fig.mesh.paints)).toEqual(new Set(["body", "head", "accent", "eyes", "base"]));
  });
});

describe("export", () => {
  it("writes binary STL with one record per triangle", async () => {
    const fig = buildFigurine(wasm, directStory("a frog").characters[0]!, "lowpoly");
    const stl = toStl(fig.mesh);
    const triangles = new DataView(stl.buffer).getUint32(80, true);
    expect(triangles).toBe(fig.mesh.indices.length / 3);
    expect(stl.byteLength).toBe(84 + triangles * 50);
  });

  it("writes a 3MF in millimetres with colours, that Manifold reads back as one solid", () => {
    const fig = buildFigurine(wasm, directStory("a fox").characters[0]!, "clay");
    const files = unzipSync(to3mf(fig.mesh, "Rue"));
    const model = strFromU8(files["3D/3dmodel.model"]!);
    expect(model).toContain('unit="millimeter"');
    expect(model).toContain("<basematerials");
    expect(model.match(/<triangle /g)!.length).toBe(fig.mesh.indices.length / 3);
    expect(Object.keys(files)).toContain("[Content_Types].xml");
    const back = new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: fig.mesh.positions, triVerts: fig.mesh.indices }));
    expect(back.status()).toBe("NoError");
    back.delete();
  });
});
