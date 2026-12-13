import { type MapShapes, MapShapesProvider, type NamedMap } from "@surfaces-ui/components";
import { type ReactNode, useEffect, useState } from "react";

let loading: Promise<Record<string, NamedMap>> | undefined;

/**
 * Real shapes, as a host brings them: the US states from the Census Bureau (`us-atlas`, already drawn flat with
 * Alaska and Hawaii beside the rest) and the world's countries from Natural Earth (`world-atlas`). They are loaded
 * once, in their own chunk, after the page is up.
 */
export function loadMaps(): Promise<Record<string, NamedMap>> {
  loading ??= Promise.all([import("topojson-client"), import("us-atlas/states-albers-10m.json"), import("world-atlas/countries-110m.json")]).then(([topo, us, world]) => {
    const shapesOf = (file: unknown, object: string) => {
      const topology = ((file as { default?: unknown }).default ?? file) as Parameters<typeof topo.feature>[0];
      return topo.feature(topology, (topology.objects as Record<string, Parameters<typeof topo.feature>[1]>)[object]!) as unknown as MapShapes;
    };
    return {
      "us-states": { shapes: shapesOf(us, "states"), projected: true, description: "The US states and the District of Columbia, by name" },
      world: { shapes: shapesOf(world, "countries"), description: "The world's countries, by English name" },
    };
  });
  return loading;
}

/** The playground's maps, offered by name to every `GeoMap` an agent or a person draws here. */
export function PlaygroundMaps({ children }: { children: ReactNode }) {
  const [maps, setMaps] = useState<Record<string, NamedMap>>({});
  useEffect(() => {
    let live = true;
    void loadMaps().then(
      (loaded) => live && setMaps(loaded),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return <MapShapesProvider maps={maps}>{children}</MapShapesProvider>;
}
