# baseline

Started 2026-12-05T14:09:45.903Z. 42 runs, $14.15 at list prices.

## claude-fable-5-2

| Brief | Kept | First try | write_app | Refused | Model calls | Input | Cache written | Cache read | Output | Cost | Seconds | Routes | Components | Clean in browser | Row opens record | Figures match |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| orders | 1/1 | 0/1 | 2.0 | 1.0 | 6.0 | 21.6k | 18.8k | 94.2k | 6.2k | $0.628 | 48 | 2.0 | 16.0 | 1/1 | 1/1 | 3/3 |
| customers | 1/1 | 1/1 | 1.0 | 0.0 | 4.0 | 11.8k | 18.8k | 56.5k | 4.0k | $0.454 | 33 | 2.0 | 20.0 | 1/1 | 1/1 | 2/2 |
| catalog | 1/1 | 0/1 | 2.0 | 1.0 | 5.0 | 12.3k | 18.8k | 75.3k | 5.1k | $0.505 | 41 | 2.0 | 17.0 | 1/1 | 1/1 | 3/3 |
| triage | 0/1 | 0/1 | 0.0 | 0.0 | 3.0 | 2.1k | 0.0k | 56.5k | 0.9k | $0.064 | 10 | 0.0 | 0.0 | 0/0 | 0/0 | 0/0 |
| report | 1/1 | 0/1 | 2.0 | 1.0 | 7.0 | 54.6k | 0.0k | 131.8k | 19.5k | $1.243 | 154 | 3.0 | 71.0 | 1/1 | 0/0 | 0/0 |
| vague | 1/1 | 0/1 | 2.0 | 1.0 | 6.0 | 86.8k | 0.0k | 113.0k | 42.5k | $2.415 | 311 | 9.0 | 115.0 | 1/1 | 1/1 | 3/3 |
| **All** | 5/6 | 1/6 | 1.5 | 0.7 | 5.2 | 31.5k | 9.4k | 87.9k | 13.0k | $0.885 | 100 | 3.6 | 47.8 | 5/5 | 4/4 | 11/11 |

## claude-opus-5-5

| Brief | Kept | First try | write_app | Refused | Model calls | Input | Cache written | Cache read | Output | Cost | Seconds | Routes | Components | Clean in browser | Row opens record | Figures match |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| orders | 3/3 | 1/3 | 1.7 | 0.7 | 5.7 | 19.8k | 6.3k | 100.4k | 6.2k | $0.254 | 44 | 2.0 | 17.3 | 3/3 | 3/3 | 10/10 |
| customers | 3/3 | 1/3 | 1.7 | 0.7 | 6.0 | 22.2k | 0.0k | 113.0k | 6.3k | $0.237 | 46 | 2.0 | 20.3 | 3/3 | 3/3 | 8/8 |
| catalog | 3/3 | 0/3 | 2.0 | 1.0 | 5.3 | 14.5k | 0.0k | 100.4k | 6.0k | $0.197 | 49 | 2.0 | 18.3 | 3/3 | 3/3 | 14/14 |
| triage | 0/3 | 0/3 | 0.0 | 0.0 | 3.7 | 2.4k | 0.0k | 69.0k | 1.0k | $0.044 | 11 | 0.0 | 0.0 | 0/0 | 0/0 | 0/0 |
| report | 3/3 | 0/3 | 2.0 | 1.0 | 7.0 | 52.5k | 0.0k | 131.8k | 18.3k | $0.603 | 136 | 3.0 | 54.0 | 3/3 | 0/0 | 0/0 |
| vague | 3/3 | 1/3 | 1.7 | 0.7 | 5.3 | 62.8k | 0.0k | 100.4k | 33.3k | $0.937 | 231 | 7.7 | 89.7 | 3/3 | 3/3 | 11/11 |
| **All** | 15/18 | 3/18 | 1.5 | 0.7 | 5.5 | 29.0k | 1.0k | 102.5k | 11.8k | $0.379 | 86 | 3.3 | 39.9 | 15/15 | 12/12 | 43/43 |

## claude-sonnet-5-5

| Brief | Kept | First try | write_app | Refused | Model calls | Input | Cache written | Cache read | Output | Cost | Seconds | Routes | Components | Clean in browser | Row opens record | Figures match |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| orders | 3/3 | 3/3 | 1.0 | 0.0 | 4.0 | 5.9k | 0.0k | 75.3k | 2.3k | $0.042 | 15 | 2.0 | 12.0 | 3/3 | 3/3 | 3/3 |
| customers | 3/3 | 3/3 | 1.0 | 0.0 | 5.3 | 12.8k | 0.0k | 100.4k | 3.3k | $0.069 | 22 | 2.0 | 15.7 | 3/3 | 3/3 | 4/4 |
| catalog | 3/3 | 2/3 | 1.3 | 0.3 | 4.3 | 6.4k | 0.0k | 81.6k | 2.5k | $0.046 | 16 | 2.0 | 12.7 | 3/3 | 3/3 | 9/9 |
| triage | 3/3 | 0/3 | 2.0 | 1.0 | 6.0 | 18.9k | 0.0k | 113.0k | 7.6k | $0.125 | 44 | 2.0 | 16.7 | 3/3 | 3/3 | 0/0 |
| report | 3/3 | 0/3 | 2.0 | 1.0 | 6.3 | 32.4k | 0.0k | 119.3k | 10.8k | $0.185 | 61 | 3.0 | 36.3 | 3/3 | 0/0 | 0/0 |
| vague | 3/3 | 1/3 | 1.7 | 0.7 | 5.0 | 28.9k | 0.0k | 94.2k | 14.2k | $0.209 | 73 | 5.3 | 46.0 | 3/3 | 3/3 | 4/4 |
| **All** | 18/18 | 9/18 | 1.5 | 0.5 | 5.2 | 17.5k | 0.0k | 97.3k | 6.8k | $0.113 | 38 | 2.7 | 23.2 | 18/18 | 15/15 | 20/20 |

## Problems validateApp reported

| Kind | Times | Runs | Models | Example |
|---|---|---|---|---|
| Too small: expected number to be >=N | 22 | 16 | fable-5-2, opus-5-5, sonnet-5-5 | /pages/1/page/details/height: Too small: expected number to be >=160 |
| Only a string, number or boolean can be kept in the address. | 14 | 14 | fable-5-2, opus-5-5, sonnet-5-5 | /state/filters/keep: Only a string, number or boolean can be kept in the address. |

## Runs that kept no app, or reported an error

- baseline-triage-fable-5-2-1: not kept; no error reported. Said: I haven't built the app, because the retail source has no support-ticket data. Its tables are customers, inventory, order_items, orders, products, returns and stores, and searches for "ticket" and "support" found nothing.  Two things would be missing even with a workaround:  - **No tickets, priority or status.** A queue of open tickets by priority needs columns that don't exist here. The closest t
- baseline-triage-opus-5-5-1: not kept; no error reported. Said: I didn't build the app yet because the retail source has no support tickets to triage.  **What's in it:** customers, inventory, order_items, orders, products, returns and stores. I searched for "ticket" and "support" and found nothing. No table has a priority, a status like open or closed, or a person assigned to it. So I can't show a queue of open tickets by priority.  **About assigning and closi
- baseline-triage-opus-5-5-2: not kept; no error reported. Said: I haven't built the app yet because the retail source has no support tickets in it. Its seven tables are customers, inventory, order_items, orders, products, returns and stores. I searched for "ticket", "support", "issue" and "case" and found nothing. None of the tables has a priority, a status like open or closed, or a person assigned to it, so a queue built on this source would have to make all 
- baseline-triage-opus-5-5-3: not kept; no error reported. Said: I haven't built the app yet, because the retail source has no support tickets in it. I searched for tables with "ticket" or "support" in the name and found none. The source only has customers, inventory, order_items, orders, products, returns and stores. Nothing in it records a ticket's priority, status (open or closed) or the person it's assigned to.  The closest thing is the returns table, which

