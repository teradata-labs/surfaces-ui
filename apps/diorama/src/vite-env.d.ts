/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Where the page opens when the address does not say: "agents" for the public site (`.env.site`). */
  readonly VITE_DIORAMA_START?: string;
  /** "true" when built to be served as plain files (`.env.site`): the page asks no server for anything. */
  readonly VITE_DIORAMA_STATIC?: string;
}
