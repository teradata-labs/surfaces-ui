export const LUCIDE_VERSION: string;
export function lucideLicense(): string;
export function readIcons(): { name: string; group: string; source: "lucide" | "surfaces"; from?: string; nodes: [string, Record<string, string>][] }[];
export function generate(): Record<string, string>;
export function parts(svg: string, file: string): [string, Record<string, string>][];
