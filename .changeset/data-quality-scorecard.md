---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
---

Add `QualityScorecard`, data quality over time: every check of every dataset with how it stands now, how long it has stood that way and how it went in each of the last runs, failing checks first, with what began failing and what recovered in the latest run. `PipelineQuality` reads the same from a `Pipelines` backend's own runs (`getPipeline` and `listRuns`; no new call for a backend to implement), and `qualityOf(pipeline, runs)` gives the scorecard's data from them. Both are in the analytics catalog.
