# after

Started 2026-12-05T14:38:12.868Z. 26 runs, $3.63 at list prices.

## claude-opus-5-5

| Brief | Kept | First try | write_app | Refused | Model calls | Input | Cache written | Cache read | Output | Cost | Seconds | Routes | Components | Clean in browser | Row opens record | Figures match |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| orders | 2/2 | 2/2 | 1.0 | 0.0 | 4.5 | 9.8k | 9.6k | 77.2k | 3.1k | $0.164 | 26 | 2.0 | 13.5 | 2/2 | 2/2 | 4/4 |
| customers | 2/2 | 2/2 | 1.0 | 0.0 | 4.0 | 6.9k | 9.6k | 67.5k | 3.2k | $0.153 | 27 | 2.0 | 15.5 | 2/2 | 2/2 | 6/6 |
| catalog | 2/2 | 2/2 | 1.0 | 0.0 | 4.0 | 6.2k | 0.0k | 77.2k | 3.3k | $0.106 | 30 | 2.0 | 16.0 | 2/2 | 2/2 | 8/8 |
| report | 2/2 | 2/2 | 1.0 | 0.0 | 6.0 | 32.3k | 0.0k | 115.8k | 12.4k | $0.401 | 101 | 3.0 | 54.5 | 2/2 | 0/0 | 0/0 |
| **All** | 8/8 | 8/8 | 1.0 | 0.0 | 4.6 | 13.8k | 4.8k | 84.4k | 5.5k | $0.206 | 46 | 2.3 | 24.9 | 8/8 | 6/6 | 18/18 |

## claude-sonnet-5-5

| Brief | Kept | First try | write_app | Refused | Model calls | Input | Cache written | Cache read | Output | Cost | Seconds | Routes | Components | Clean in browser | Row opens record | Figures match |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| orders | 3/3 | 3/3 | 1.0 | 0.0 | 4.0 | 6.1k | 6.4k | 70.7k | 2.5k | $0.060 | 17 | 2.0 | 12.0 | 3/3 | 3/3 | 3/3 |
| customers | 3/3 | 2/3 | 1.3 | 0.3 | 4.3 | 8.5k | 6.4k | 77.2k | 3.3k | $0.074 | 20 | 2.0 | 14.3 | 3/3 | 3/3 | 4/4 |
| catalog | 3/3 | 3/3 | 1.3 | 0.0 | 4.3 | 6.4k | 6.4k | 77.2k | 2.5k | $0.062 | 16 | 2.0 | 13.0 | 3/3 | 3/3 | 9/9 |
| triage | 3/3 | 3/3 | 1.0 | 0.0 | 5.3 | 12.3k | 6.4k | 96.5k | 4.2k | $0.093 | 29 | 2.0 | 17.7 | 3/3 | 3/3 | 0/0 |
| report | 3/3 | 3/3 | 1.0 | 0.0 | 5.0 | 16.0k | 0.0k | 96.5k | 6.8k | $0.110 | 41 | 3.0 | 30.7 | 3/3 | 0/0 | 0/0 |
| vague | 3/3 | 2/3 | 1.7 | 0.3 | 4.7 | 34.9k | 0.0k | 90.0k | 18.3k | $0.262 | 91 | 6.0 | 56.3 | 3/3 | 3/3 | 5/5 |
| **All** | 18/18 | 16/18 | 1.2 | 0.1 | 4.6 | 14.0k | 4.3k | 84.7k | 6.3k | $0.110 | 36 | 2.8 | 24.0 | 18/18 | 15/15 | 21/21 |

## Problems validateApp reported

| Kind | Times | Runs | Models | Example |
|---|---|---|---|---|
| Unrecognized key: “…” | 2 | 2 | sonnet-5-5 | /pages/1/page/orders/: Unrecognized key: "hidden" |

