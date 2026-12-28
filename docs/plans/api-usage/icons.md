# Who uses each export of `@surfaces-ui/icons`

Written 28 December 2026 by `scripts/api-usage.mjs`. A proposal input: nothing here has been removed. How the classes are decided is in [README.md](README.md).

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| component | 1 | 0 | 0 | 0 | 0 | 1 |
| function | 1 | 0 | 1 | 0 | 0 | 2 |
| const | 196 | 1 | 4 | 0 | 0 | 201 |
| interface | 2 | 0 | 2 | 0 | 0 | 4 |
| type | 3 | 0 | 1 | 0 | 0 | 4 |
| **All** | **203** | **1** | **8** | **0** | **0** | **212** |

## E: used nowhere (0)

None.

## D: used only inside the package (0)

None.

## C: used only by apps, scripts and other packages' tests (8)

No guide and no other package's source imports these.

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `ICON_GROUPS` | const, value in its type | `groups.ts` | apps/playground/src/areas/IconsPage.tsx | written in docs/icons.md; has a doc comment; `@surfaces-ui/icons/groups` is its only home |
| `ICON_GROUP_LABELS` | const | `search.ts` | apps/playground/src/areas/IconsPage.tsx | written in docs/icons.md; has a doc comment; `@surfaces-ui/icons/search` is its only home |
| `ICON_INFO` | const | `info.ts` | apps/playground/src/areas/IconsPage.tsx | written in docs/icons.md; has a doc comment; `@surfaces-ui/icons/info` is its only home |
| `ICON_STROKE` | const, value in its type | `Icon.tsx` | apps/playground/src/iconCode.ts | has a doc comment; its file also exports 4 names of class A or B |
| `IconGroup` | type | `groups.ts` | apps/playground/src/areas/IconsPage.tsx | `@surfaces-ui/icons/groups` is its only home |
| `IconInfo` | interface | `info.ts` | apps/playground/src/areas/IconsPage.tsx | `@surfaces-ui/icons/info` is its only home |
| `IconSearch` (by signature) | interface | `search.ts` | the signature of `searchIcons` | the signature of `searchIcons` uses it; `@surfaces-ui/icons/search` is its only home |
| `searchIcons` | helper | `search.ts` | apps/playground/src/areas/IconsPage.tsx | written in docs/icons.md, docs/releases/0.7.0.md, llms.txt; has a doc comment; `@surfaces-ui/icons/search` is its only home |

## B: used by another package (1)

1 directly: `iconFrame`

## A: documented (203)

197 directly: `ICONS`, `Icon`, `activityIcon`, `addDatabaseIcon`, `addIcon`, `addPersonIcon`, `adjustIcon`, `agentIcon`, `alignLeftIcon`, `alignRightIcon`, `antiJoinIcon`, `archiveIcon`, `areaChartIcon`, `attachIcon`, `backIcon`, `barChartIcon`, `blockedIcon`, `boldIcon`, `bookIcon`, `bookmarkIcon`, `bottomPanelIcon`, `branchIcon`, `bugIcon`, `calendarIcon`, `chatIcon`, `closeIcon`, `cloudIcon`, `codeFileIcon`, `codeIcon`, `cohortIcon`, `collapseAllIcon`, `collapseIcon`, `columnChartIcon`, `columnIcon`, `columnsIcon`, `commentIcon`, `compareIcon`, `computeIcon`, `confirmAllIcon`, `confirmIcon`, `conversationsIcon`, `darkIcon`, `dashboardIcon`, `databaseIcon`, `declineIcon`, `dimensionIcon`, `dislikeIcon`, `distributionIcon`, `downloadIcon`, `dragHandleIcon`, `duplicateIcon`, `editIcon`, `eraseIcon`, `errorIcon`, `expandAllIcon`, `expandIcon`, `exportIcon`, `failureIcon`, `favoriteIcon`, `fileIcon`, `filterIcon`, `firstIcon`, `fitToViewIcon`, `flowIcon`, `folderIcon`, `formulaIcon`, `forwardIcon`, `fullJoinIcon`, `gaugeIcon`, `generateIcon`, `goIntoIcon`, `gridViewIcon`, `helpIcon`, `hideIcon`, `hideSidebarIcon`, `historyIcon`, `homeIcon`, `imageIcon`, `importIcon`, `incrementalLoadIcon`, `infoIcon`, `innerJoinIcon`, `isIconName`, `italicIcon`, `keyIcon`, `labelIcon`, `lastIcon`, `layersIcon`, `leftJoinIcon`, `leftPanelIcon`, `libraryIcon`, `lightIcon`, `likeIcon`, `lineChartIcon`, `lineageDownstreamIcon`, `lineageUpstreamIcon`, `linkIcon`, `listViewIcon`, `loadDataIcon`, `loadingIcon`, `lockIcon`, `mapIcon`, `maximizeIcon`, `measureIcon`, `menuIcon`, `mergeIcon`, `microphoneIcon`, `minimizeIcon`, `modelIcon`, `moneyIcon`, `moreBelowIcon`, `moreIcon`, `moveDownIcon`, `moveIcon`, `moveUpIcon`, `newFileIcon`, `newFolderIcon`, `nextIcon`, `noteIcon`, `notificationsIcon`, `numberIcon`, `openElsewhereIcon`, `openFolderIcon`, `organizationIcon`, `packageIcon`, `pauseIcon`, `pendingIcon`, `peopleIcon`, `percentIcon`, `personIcon`, `pieChartIcon`, `pinIcon`, `pivotIcon`, `placeIcon`, `pluginIcon`, `powerIcon`, `previousIcon`, `printIcon`, `protectedIcon`, `queryIcon`, `readAloudIcon`, `redoIcon`, `refreshIcon`, `removeIcon`, `removePersonIcon`, `renameIcon`, `resetIcon`, `reviewIcon`, `rightPanelIcon`, `rowsIcon`, `runIcon`, `saveIcon`, `scatterChartIcon`, `scheduleIcon`, `schemaDriftIcon`, `searchDatabaseIcon`, `searchIcon`, `selectAllIcon`, `semanticModelIcon`, `sendIcon`, `serverIcon`, `settingsIcon`, `shareIcon`, `shieldIcon`, `showIcon`, `showSidebarIcon`, `signInIcon`, `signOutIcon`, `sortAscendingIcon`, `sortDescendingIcon`, `sortIcon`, `splitViewIcon`, `spreadsheetIcon`, `stackedChartIcon`, `stopIcon`, `subtractIcon`, `successIcon`, `tableIcon`, `tagIcon`, `targetIcon`, `tasksIcon`, `terminalIcon`, `testIcon`, `textFileIcon`, `textIcon`, `themeIcon`, `timeIcon`, `treeIcon`, `trendIcon`, `undoIcon`, `uploadIcon`, `verifiedIcon`, `warningIcon`, `widerIcon`, `workflowIcon`, `zoomInIcon`, `zoomOutIcon`

6 by signature (a type that one of the names above, or a name of this class in another package, uses): `ICON_NAMES`, `IconDrawing`, `IconName`, `IconNode`, `IconProps`, `IconTag`
