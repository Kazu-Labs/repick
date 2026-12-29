// Line-based protocol for native clients. No shell commands or source text are
// accepted as input. An apply request must echo the stamp from its preview.
export function editor(h, [op, name, version, stamp, ...rest]) {
  if (!name || rest.length || /[\r\n]/.test(name)) throw Error('Choose a local project file.')
  if (op === 'history' && !version) {
    const { copies } = h.browse({ name })
    for (const c of copies.filter((c) => !c.matches).slice(0, 50))
      console.log(
        c.id +
          '\t' +
          new Date(c.created).toLocaleString() +
          ' · ' +
          c.label.replace(/[\x00-\x1f]/g, ' '),
      )
    return
  }
  if (!/^[1-9]\d*$/.test(version)) throw Error('Choose a saved copy.')
  const { picks, conflicts } = h.suggest(null, +version, (n) => n === name)
  if (!picks.length) throw Error(conflicts[0]?.message || 'No different copy available.')
  const review = h.review(picks)
  if (op === 'preview' && !stamp) {
    const diff = review.changes[0].diff
    if (diff.length > 200000 || diff.startsWith('Large change.'))
      throw Error('Open project history to review a large change.')
    console.log(
      [review.stamp, ...review.warnings, diff || 'Only file metadata changes.'].join('\n'),
    )
    return
  }
  if (op !== 'apply' || stamp !== review.stamp)
    throw Error('Files changed. Review this copy again.')
  const result = h.apply(picks, stamp)
  console.log('Restored ' + name + ' · #' + result.id + '. Run repick restore undo to reverse.')
}
