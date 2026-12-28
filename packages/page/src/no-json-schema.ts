// Stands in for the two modules of zod that write a schema out as JSON Schema (`core/json-schema-processors.js` and
// `core/to-json-schema.js`), which every zod schema carries whether or not anything asks. The page and connected
// scripts draw and check; they never write JSON Schema (`catalogJson`, `catalogEditorSchema` and the agent prompts are
// not in them, and check-bundle.mjs fails the build if they get in). The document script is built without this
// stand-in: its chat's prompt (`deckEditPrompt`, over `catalogPrompt`) writes each component's props from JSON Schema. Reading JSON Schema (`contractSchema`, for `expects` and a page's own components)
// is another module and is still carried. A new export in either module fails the build with MISSING_EXPORT: add it here.
const leftOut = (): never => {
  throw new Error("This script does not write JSON Schema. Use @surfaces-ui/document in a build of your own for catalogJson or toJSONSchema.");
};

// core/to-json-schema.js
export const initializeContext = leftOut;
export const handleUnrepresentable = leftOut;
export const processSchema = leftOut;
export const process = leftOut;
export const extractDefs = leftOut;
export const finalize = leftOut;
export const createToJSONSchemaMethod = () => leftOut;
export const createStandardJSONSchemaMethod = () => leftOut;

// core/json-schema-processors.js
export const toJSONSchema = leftOut;
export const aggregateChecks = leftOut;
export const allProcessors = {};
export const stringProcessor = leftOut;
export const numberProcessor = leftOut;
export const booleanProcessor = leftOut;
export const bigintProcessor = leftOut;
export const symbolProcessor = leftOut;
export const nullProcessor = leftOut;
export const undefinedProcessor = leftOut;
export const voidProcessor = leftOut;
export const neverProcessor = leftOut;
export const anyProcessor = leftOut;
export const unknownProcessor = leftOut;
export const dateProcessor = leftOut;
export const enumProcessor = leftOut;
export const literalProcessor = leftOut;
export const nanProcessor = leftOut;
export const templateLiteralProcessor = leftOut;
export const fileProcessor = leftOut;
export const successProcessor = leftOut;
export const customProcessor = leftOut;
export const functionProcessor = leftOut;
export const transformProcessor = leftOut;
export const mapProcessor = leftOut;
export const setProcessor = leftOut;
export const arrayProcessor = leftOut;
export const objectProcessor = leftOut;
export const unionProcessor = leftOut;
export const intersectionProcessor = leftOut;
export const tupleProcessor = leftOut;
export const recordProcessor = leftOut;
export const nullableProcessor = leftOut;
export const nonoptionalProcessor = leftOut;
export const defaultProcessor = leftOut;
export const prefaultProcessor = leftOut;
export const catchProcessor = leftOut;
export const pipeProcessor = leftOut;
export const readonlyProcessor = leftOut;
export const promiseProcessor = leftOut;
export const optionalProcessor = leftOut;
export const lazyProcessor = leftOut;
