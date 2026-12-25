# Try a restore

Open a copy of any example directory. Use the Repick dashboard to save a checkpoint. Change the free shipping threshold from 75 to 50, then run the matching command below. The check should fail. Refresh the dashboard, select your checkpoint, pick the shipping function or changed lines, review and apply. Run the check again to see it pass.

| Folder | Command from that folder |
| --- | --- |
| python | `python -m unittest` |
| node | `node basket.mjs` |
| go | `go run main.go` |
| rust | `rustc main.rs -o example && ./example` |

To keep the results on your timeline, prefix an executable with `npx @kazu-labs/repick@latest test --`. Compile the Rust example before using this prefix with its binary.
