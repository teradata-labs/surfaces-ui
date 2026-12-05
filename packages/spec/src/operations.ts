import type { JsonObject } from "@bufbuild/protobuf";
import { checkOperationArgs } from "@surfaces-ui/data";
import type { ValidateAppOptions } from "@surfaces-ui/document";
import type { OperationDefinition } from "@surfaces-ui/proto";

/**
 * What `validateApp` needs to check an app's `run` actions against the server's operations: pass it as the third
 * argument. `definitions` is what `Operations.listOperations` answers. The arguments a `run` writes out are checked
 * with `checkOperationArgs`, the code every backend checks them with, so a field means the same in both places.
 *
 *   const { operations } = await backend.listOperations({});
 *   validateApp(app, catalog, appOperationChecks(operations));
 */
export function appOperationChecks(definitions: readonly OperationDefinition[]): Required<ValidateAppOptions> {
  const byId = new Map(definitions.map((definition) => [definition.id, definition]));
  return {
    operations: definitions,
    checkArgs: (operation, literals) => {
      const definition = byId.get(operation.id);
      return definition ? checkOperationArgs(definition, literals as JsonObject).errors.map((error) => ({ field: error.field, message: error.message })) : [];
    },
  };
}
