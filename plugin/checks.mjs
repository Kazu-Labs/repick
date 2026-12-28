import { stripVTControlCharacters } from 'node:util'

// Only recognize runner summaries. Arbitrary commands can succeed without a count.
// Rust in particular often runs an empty doc-test suite after real tests.
export function testCount(text = '') {
  const lines = stripVTControlCharacters(text).split(/\r?\n/)
  let total
  let empty = false
  let goTests = false
  let goEmpty = false
  let aggregate
  for (const line of lines) {
    const match =
      /^(?:Ran (\d+) tests? in |(?:ℹ|#) tests (\d+)\s*$)/.exec(line) ||
      /^(?:=+ )?(\d+) passed(?:,| in |$)/.exec(line) ||
      /^test result: ok\. (\d+) passed;/.exec(line) ||
      /^\s*Tests\s+([0-9]+) passed \(\d+\)/.exec(line) ||
      /^Tests:\s+.*?\b(\d+) total\s*$/.exec(line)
    // Maven and XCTest repeat totals for each suite, then for the entire run.
    const summary =
      /^\s*Executed (\d+) tests?,? with /.exec(line) ||
      /^(?:\[INFO\] )?Tests run: (\d+), Failures:/.exec(line)
    if (summary) aggregate = Number(summary[1])
    if (/^\?\s+\S+\s+\[no test files\]$/.test(line)) goEmpty = true
    if (/^ok\s+\S+\s+/.test(line)) goTests = true
    if (match) {
      const count = Number(match.slice(1).find((v) => v !== undefined))
      if (Number.isSafeInteger(count)) total = (total ?? 0) + count
    }
    if (/^(?:=+ )?(?:no tests ran in |No tests found(?:,|$))/.test(line)) empty = true
  }
  return total ?? aggregate ?? (empty || (goEmpty && !goTests) ? 0 : undefined)
}

export const noTests = 'No tests ran. Check test discovery or choose a different command.'
