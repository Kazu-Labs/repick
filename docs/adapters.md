# Symbol adapter SDK

A trusted Node host can extend **Pick parts** for another text format. Install the package locally. Import the SDK in your own launcher, then register a function that returns names and half-open UTF-16 character offsets in the original text.

```js
import { registerAdapter, segments, startDashboard } from '@kazu-labs/repick/sdk'

const unregister = registerAdapter('props', text =>
  Array.from(text.matchAll(/^([A-Za-z_]+)=.*$/gm), match => ({
    name: match[1],
    start: match.index,
    end: match.index + match[0].length,
  })),
)

console.log(segments('theme.props', { text: 'color=blue' }, { text: 'color=red' }))
const server = await startDashboard(process.cwd())
server.once('close', unregister)
```

Run this launcher from the project instead of the normal CLI. Only trusted code in the current process can register adapters. Repick does not auto-load project scripts. Return a stable, unique name for each symbol. Duplicates are omitted. Invalid spans or parser failures fall back to line changes. Adapters receive source and have full process privileges. Never auto-load untrusted code.

Test both directions, moved symbols, duplicated names, malformed input, emoji, CRLF and edits that share a line. Use `npm test` for the repository suite and `npm run benchmark -- 5000` for the synthetic large-folder benchmark.
