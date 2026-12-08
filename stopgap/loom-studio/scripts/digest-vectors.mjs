// Writes internal/digest/testdata/vectors.json: run from frontend/ as
//   cp ../scripts/digest-vectors.mjs v.tmp.mjs && node v.tmp.mjs > ../internal/digest/testdata/vectors.json; rm v.tmp.mjs
import { canonicalJson, contentDigest } from "@surfaces-ui/data";
const cases = [
  null, true, 0, -0, 1, -1.5, 1e21, 1e-7, 0.000001, 123456789012345680000, 1.7976931348623157e308, 5e-324, 0.1, 100, 1e20,
  "", "plain", "quote\" back\\ slash/", "ctl\b\f\n\r\t\u0001\u001f\u007f", "<>&  ", "é 日本 😀",
  [], {}, [1, [2, { b: 1, a: [] }]],
  { b: 1, a: 2, "": 0, "😀": 1, "￿": 2, Z: 1, z: 1, "10": 1, "9": 1 },
  { operation: "close_account", args: { id: 7, reason: "left", when: null, tags: ["x", "y"], amount: 1200.5 } },
];
const out = [];
for (const c of cases) out.push({ input: JSON.stringify(c), canonical: canonicalJson(c), digest: await contentDigest(c) });
process.stdout.write(JSON.stringify(out, null, 1) + "\n");
