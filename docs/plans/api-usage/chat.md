# Who uses each export of `@surfaces-ui/chat`

Written 28 December 2026 by `scripts/api-usage.mjs`. A proposal input: nothing here has been removed. How the classes are decided is in [README.md](README.md).

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| component | 4 | 0 | 3 | 14 | 7 | 28 |
| hook | 0 | 0 | 0 | 4 | 0 | 4 |
| function | 5 | 0 | 7 | 26 | 6 | 44 |
| const | 1 | 0 | 2 | 3 | 4 | 10 |
| interface | 49 | 0 | 3 | 17 | 3 | 72 |
| type | 8 | 0 | 1 | 2 | 0 | 11 |
| **All** | **67** | **0** | **16** | **66** | **20** | **169** |

## E: used nowhere (20)

No file but the one that declares each of these imports it.

| Name | Kind | Declared in | Why it may still be meant as public |
|---|---|---|---|
| `ActionsCard` | component | `Chat.tsx` | a component: what it is for is the people who install the package; written in docs/releases/0.2.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `ActionsCardProps` | interface | `Chat.tsx` | its file also exports 3 names of class A or B |
| `ChatActivity` | interface | `useChat.ts` | has a doc comment; its file also exports 4 names of class A or B |
| `ConnectorsPanel` | component | `ChatPanels.tsx` | a component: what it is for is the people who install the package; has a doc comment |
| `DomainList` | component | `AttachDataPanel.tsx` | a component: what it is for is the people who install the package; has a doc comment; its file also exports 1 names of class A or B |
| `ModelLevelBars` | component | `selectors.tsx` | a component: what it is for is the people who install the package; written in docs/releases/0.2.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `ModelsPanel` | component | `ChatPanels.tsx` | a component: what it is for is the people who install the package; has a doc comment |
| `SkillsPanel` | component | `ChatPanels.tsx` | a component: what it is for is the people who install the package; has a doc comment |
| `ToolSteps` | component | `Chat.tsx` | a component: what it is for is the people who install the package; written in docs/getting-started.md; has a doc comment; its file also exports 3 names of class A or B |
| `ToolStepsProps` | interface | `Chat.tsx` | its file also exports 3 names of class A or B |
| `analyticsChatDoc` | const | `appComponents.ts` | nothing found |
| `chatDoc` | const | `appComponents.ts` | nothing found |
| `describeSurface` | helper | `artifacts.ts` | has a doc comment; its file also exports 2 names of class A or B |
| `miniChatDoc` | const | `appComponents.ts` | written in docs/releases/0.11.1.md |
| `pageStudioDoc` | const | `appComponents.ts` | nothing found |
| `scriptEvents` | helper | `conversation.ts` | has a doc comment; its file also exports 4 names of class A or B |
| `sessionMatches` | helper | `SessionList.tsx` | has a doc comment; its file also exports 4 names of class A or B |
| `sessionSources` | helper | `sessions.ts` | has a doc comment; its file also exports 5 names of class A or B |
| `setupSummary` | helper | `selectors.tsx` | has a doc comment; its file also exports 3 names of class A or B |
| `sortSessions` | helper | `SessionList.tsx` | has a doc comment; its file also exports 4 names of class A or B |

## D: used only inside the package (66)

Every importer is a file of this package (its tests among them).

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `AgentSetupPanel` | component | `ChatPanels.tsx` | AnalyticsChat.tsx | a component: what it is for is the people who install the package |
| `AgentSetupPanelProps` (by signature) | interface | `ChatPanels.tsx` |  | the signature of `AgentSetupPanel` uses it; has a doc comment |
| `ApprovalCard` | component | `Approval.tsx` | Chat.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.3.0.md; has a doc comment |
| `ApprovalCardProps` (by signature) | interface | `Approval.tsx` |  | the signature of `ApprovalCard` uses it |
| `ArtifactList` | component | `ArtifactList.tsx` | AnalyticsChat.tsx, artifacts.test.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.10.0.md, docs/releases/0.11.0.md, docs/status.md and 1 more; has a doc comment; its file also exports 1 names of class A or B |
| `ArtifactListProps` (by signature) | interface | `ArtifactList.tsx` |  | the signature of `ArtifactList` uses it; its file also exports 1 names of class A or B |
| `AttachDataPanel` | component | `AttachDataPanel.tsx` | AnalyticsChat.tsx, ChatComposer.tsx, artifacts.test.tsx | a component: what it is for is the people who install the package; written in docs/api-stability.md; has a doc comment; its file also exports 1 names of class A or B |
| `ChatAction` | type | `thread.ts` | chat.test.tsx, reply.test.tsx, useChat.ts | its file also exports 14 names of class A or B |
| `ChatHeader` | component | `ChatHeader.tsx` | AnalyticsChat.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.10.0.md, llms.txt; has a doc comment |
| `ChatHeaderProps` (by signature) | interface | `ChatHeader.tsx` |  | the signature of `ChatHeader` uses it |
| `ChatMenuButton` | component | `Menu.tsx` | ChatComposer.tsx, ChatHeader.tsx, SessionList.tsx and 2 more | a component: what it is for is the people who install the package; written in docs/api-stability.md; has a doc comment |
| `ChatMenuButtonProps` (by signature) | interface | `Menu.tsx` |  | the signature of `ChatMenuButton` uses it; written in docs/api-stability.md |
| `ChatMenuGroup` | component | `Menu.tsx` | ChatComposer.tsx, ChatHeader.tsx, SessionList.tsx and 1 more | a component: what it is for is the people who install the package; written in docs/api-stability.md |
| `ChatMenuItem` | component | `Menu.tsx` | ChatComposer.tsx, ChatHeader.tsx, SessionList.tsx and 1 more | a component: what it is for is the people who install the package; written in docs/api-stability.md; has a doc comment |
| `Composer` | const | `ChatComposer.tsx` | Chat.tsx, MiniChat.tsx | has a doc comment; its file also exports 6 names of class A or B |
| `ConnectorsPanelProps` (by signature) | interface | `ChatPanels.tsx` |  | the signature of `AgentSetupPanelProps` uses it |
| `HELP_READ_ONLY` | const, value in its type | `reply.ts` | reply.test.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `ModelMenu` | component | `selectors.tsx` | ChatComposer.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 3 names of class A or B |
| `ModelMenuProps` (by signature) | interface | `selectors.tsx` |  | the signature of `ModelMenu` uses it; its file also exports 3 names of class A or B |
| `ReplyToolbar` | component | `ReplyToolbar.tsx` | Chat.tsx | a component: what it is for is the people who install the package; has a doc comment |
| `ReplyToolbarProps` (by signature) | interface | `ReplyToolbar.tsx` |  | the signature of `ReplyToolbar` uses it |
| `SelectorProps` (by signature) | interface | `selectors.tsx` |  | the signature of `ModelMenuProps` uses it; its file also exports 3 names of class A or B |
| `SessionGroupOf` (by signature) | interface | `SessionList.tsx` |  | the signature of `arrangeSessions` uses it; its file also exports 4 names of class A or B |
| `SessionList` | component | `SessionList.tsx` | AnalyticsChat.tsx, sessions.test.tsx | a component: what it is for is the people who install the package; written in llms.txt; has a doc comment; its file also exports 4 names of class A or B |
| `SessionListProps` (by signature) | interface | `SessionList.tsx` |  | the signature of `SessionList` uses it; its file also exports 4 names of class A or B |
| `SetupMenu` | component | `selectors.tsx` | ChatComposer.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 3 names of class A or B |
| `SetupMenuProps` (by signature) | interface | `selectors.tsx` |  | the signature of `SetupMenu` uses it; its file also exports 3 names of class A or B |
| `StudioChange` (by signature) | interface | `PageStudio.tsx` |  | the signature of `UsePageStudio` uses it; has a doc comment; its file also exports 2 names of class A or B |
| `Suggestions` | component | `Chat.tsx` | AnalyticsChat.tsx, MiniChat.tsx | a component: what it is for is the people who install the package; written in docs/api-stability.md, docs/getting-started.md; has a doc comment; its file also exports 3 names of class A or B |
| `SuggestionsProps` (by signature) | interface | `Chat.tsx` |  | the signature of `Suggestions` uses it; its file also exports 3 names of class A or B |
| `UsageGauge` | component | `Chat.tsx` | AnalyticsChat.tsx, chat.test.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.7.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `UsePageStudio` (by signature) | interface | `PageStudio.tsx` |  | the signature of `usePageStudio` uses it; its file also exports 2 names of class A or B |
| `UseVoiceOptions` (by signature) | interface | `voice.ts` |  | the signature of `useVoice` uses it; its file also exports 1 names of class A or B |
| `Voice` (by signature) | interface | `voice.ts` |  | the signature of `useVoice` uses it; written in docs/looks.md; its file also exports 1 names of class A or B |
| `VoiceState` (by signature) | type | `voice.ts` |  | the signature of `Voice` uses it; has a doc comment; its file also exports 1 names of class A or B |
| `aboutReply` | helper | `reply.ts` | MiniChat.tsx, reply.test.tsx | written in docs/agent-integration.md, llms.txt; has a doc comment; its file also exports 8 names of class A or B |
| `arrangeSessions` | helper | `SessionList.tsx` | sessions.test.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `artifactCounts` | helper | `artifacts.ts` | ArtifactList.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `choosesModel` | helper | `ChatPanels.tsx` | AnalyticsChat.tsx | has a doc comment |
| `currentAgent` | helper | `selectors.tsx` | ChatPanels.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `currentProvider` | helper | `selectors.tsx` | ChatPanels.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `dayBucket` | helper | `SessionList.tsx` | sessions.test.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `domainRefs` | helper | `domains.ts` | AttachDataPanel.tsx, artifacts.test.tsx | written in docs/releases/0.10.0.md; has a doc comment; its file also exports 2 names of class A or B |
| `emptyThread` | const | `thread.ts` | analytics.test.tsx, artifacts.test.tsx, attachments.test.tsx and 5 more | its file also exports 14 names of class A or B |
| `onIds` | helper | `selectors.tsx` | ChatPanels.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `parseThread` | helper | `thread.ts` | actions.test.tsx, attachments.test.tsx, conversation.ts and 3 more | written in docs/agent-integration.md; has a doc comment; its file also exports 14 names of class A or B |
| `placeChatPanel` | helper | `AnalyticsChat.tsx` | analytics.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `reduceThread` | helper | `thread.ts` | artifacts.test.tsx, attachments.test.tsx, chat.test.tsx and 3 more | has a doc comment; its file also exports 14 names of class A or B |
| `replyContext` | helper | `reply.ts` | Chat.tsx, reply.test.tsx | written in docs/agent-integration.md, llms.txt; has a doc comment; its file also exports 8 names of class A or B |
| `replyContextText` | helper | `reply.ts` | reply.test.tsx | written in docs/agent-integration.md; has a doc comment; its file also exports 8 names of class A or B |
| `replyQuestion` | helper | `reply.ts` | Chat.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `replyRef` | helper | `reply.ts` | Chat.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `replyText` | helper | `reply.ts` | Chat.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `sessionTitle` | helper | `sessions.ts` | AnalyticsChat.tsx | has a doc comment; its file also exports 5 names of class A or B |
| `settingsRequest` | helper | `useChat.ts` | composer.test.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `speakableText` | helper | `speech.ts` | Chat.tsx, composer.test.tsx, voice.ts | has a doc comment; its file also exports 3 names of class A or B |
| `studioPrompt` | helper | `PageStudio.tsx` | chat.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `surfaceKey` | helper | `thread.ts` | chat.test.tsx | has a doc comment; its file also exports 14 names of class A or B |
| `threadArtifacts` | helper | `artifacts.ts` | AnalyticsChat.tsx, artifacts.test.tsx | written in docs/releases/0.10.0.md, llms.txt; has a doc comment; its file also exports 2 names of class A or B |
| `toggle` | helper | `selectors.tsx` | ChatPanels.tsx | written in docs/recipes/cross-filter-dashboard.md, docs/recipes/web-components.md, state/README.md; has a doc comment; its file also exports 3 names of class A or B |
| `useChat` | hook | `useChat.ts` | AnalyticsChat.tsx, Chat.tsx, MiniChat.tsx | a hook: what it is for is the people who install the package; written in docs/agent-integration.md, docs/getting-started.md, docs/plan.md and 2 more; has a doc comment; its file also exports 4 names of class A or B |
| `useHandoffDraft` | hook | `Chat.tsx` | AnalyticsChat.tsx | a hook: what it is for is the people who install the package; has a doc comment; its file also exports 3 names of class A or B |
| `usePageStudio` | hook | `PageStudio.tsx` | chat.test.tsx | a hook: what it is for is the people who install the package; has a doc comment; its file also exports 2 names of class A or B |
| `useVoice` | hook | `voice.ts` | ChatComposer.tsx | a hook: what it is for is the people who install the package; has a doc comment; its file also exports 1 names of class A or B |
| `voiceReplyOf` | helper | `AnalyticsChat.tsx` | analytics.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `workingWords` | helper | `Chat.tsx` | chat.test.tsx | written in docs/releases/0.7.0.md; has a doc comment; its file also exports 3 names of class A or B |

## C: used only by apps, scripts and other packages' tests (16)

No guide and no other package's source imports these.

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `AgentEditorAssistOptions` (by signature) | interface | `editorAssist.ts` | the signature of `agentEditorAssist` | the signature of `agentEditorAssist` uses it |
| `CHAT_ICONS` | const | `icons.tsx` | apps/playground/src/areas/IconsPage.tsx | has a doc comment |
| `ChatComposer` | component | `ChatComposer.tsx` | apps/playground/src/areas/ComposerSide.tsx | a component: what it is for is the people who install the package; written in docs/getting-started.md, docs/releases/0.2.0.md, docs/releases/0.5.0.md; has a doc comment; its file also exports 6 names of class A or B |
| `ChatIcon` | component | `icons.tsx` | apps/playground/src/areas/IconsPage.tsx | a component: what it is for is the people who install the package |
| `ChatIconName` (by signature) | type | `icons.tsx` | the signature of `CHAT_ICONS` | the signature of `CHAT_ICONS` uses it |
| `KeyedTable` (by signature) | interface | `domains.ts` | the signature of `domainsFromKeys` | the signature of `domainsFromKeys` uses it; has a doc comment; its file also exports 2 names of class A or B |
| `MessageList` | component | `Chat.tsx` | apps/playground/src/areas/LibraryPage.tsx | a component: what it is for is the people who install the package; written in docs/agent-integration.md, docs/getting-started.md, docs/releases/0.10.0.md and 3 more; has a doc comment; its file also exports 3 names of class A or B |
| `ScriptAgentOptions` (by signature) | interface | `conversation.ts` | the signature of `scriptAgent` | the signature of `scriptAgent` uses it; its file also exports 4 names of class A or B |
| `agentEditorAssist` | helper | `editorAssist.ts` | apps/playground/src/areas/Workbench.tsx | written in docs/agent-integration.md, docs/releases/0.10.0.md, llms.txt; has a doc comment |
| `agentSurfaceId` | helper | `thread.ts` | apps/playground/src/areas/AnalysisPage.tsx | has a doc comment; its file also exports 14 names of class A or B |
| `artifactPage` | helper | `artifacts.ts` | apps/playground/src/areas/ChatPage.tsx | written in docs/releases/0.10.0.md; has a doc comment; its file also exports 2 names of class A or B |
| `chatAppComponents` | const | `appComponents.ts` | apps/playground/src/areas/ComponentCatalog.tsx, scripts/generate-docs.mjs | has a doc comment |
| `domainsFromKeys` | helper | `domains.ts` | apps/playground/src/areas/ChatPage.tsx | written in docs/releases/0.10.0.md, llms.txt; has a doc comment; its file also exports 2 names of class A or B |
| `memorySessions` | helper | `sessions.ts` | apps/playground/src/appDemos.tsx | has a doc comment; its file also exports 5 names of class A or B |
| `scriptAgent` | helper | `conversation.ts` | apps/playground/src/areas/AnalysisPage.tsx | written in docs/agent-integration.md; has a doc comment; its file also exports 4 names of class A or B |
| `scriptThread` | helper | `conversation.ts` | apps/playground/src/areas/AnalysisPage.tsx, apps/playground/src/areas/LibraryPage.tsx | written in docs/agent-integration.md; has a doc comment; its file also exports 4 names of class A or B |

## B: used by another package (0)

None.

## A: documented (67)

10 directly: `AnalyticsChat`, `AttachResult`, `Chat`, `MiniChat`, `PageStudio`, `browserSpeech`, `conversationDocument`, `conversationThread`, `librarySessions`, `parseConversation`

57 by signature (a type that one of the names above, or a name of this class in another package, uses): `AnalyticsChatProps`, `ApprovalReply`, `ArtifactAction`, `AttachDataPanelProps`, `ChatActions`, `ChatActor`, `ChatApproval`, `ChatApprovalAnswer`, `ChatArtifact`, `ChatArtifactKind`, `ChatAttachment`, `ChatButton`, `ChatChoice`, `ChatDecision`, `ChatMessage`, `ChatPanel`, `ChatPart`, `ChatProps`, `ChatProvider`, `ChatSessionSave`, `ChatSessionSummary`, `ChatSessions`, `ChatSettings`, `ChatStep`, `ChatThread`, `ChatUsage`, `ComposerContext`, `ComposerHandle`, `ComposerProps`, `ComposerToggle`, `ConversationDocument`, `ConversationLibrary`, `DataDomain`, `DomainTable`, `FEEDBACK_REASONS`, `FeedbackReason`, `MessageListProps`, `MiniChatProps`, `ModelLevel`, `PageStudioProps`, `ReplyActions`, `ReplyContext`, `ReplyFeedback`, `ReplyHandoff`, `ReplyHelp`, `ReplyRating`, `ReplyRef`, `SessionGroup`, `SessionListState`, `SessionSince`, `SessionSort`, `SpeechAdapter`, `SpeechConsent`, `SpeechHandlers`, `UseChat`, `UseChatOptions`, `VoiceReply`
