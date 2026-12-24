// Stands in for `figures.ts` of `@surfaces-ui/document` in the page scripts: what it finds is for the author or the agent
// that wrote a page, and a plain page has none to tell.
import type { SurfaceComponent, ValidationIssue } from "@surfaces-ui/spec";

export const figureDisagreements = (): string[] => [];
export const measureConflicts = (): ValidationIssue[] => [];
export const measureIssues = (_components: readonly SurfaceComponent[]): ValidationIssue[] => [];
export const tellFigures = (): void => {};
