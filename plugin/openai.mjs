/**
 * Optional server-side adapter. The key is read only when the user starts a run.
 * Never include a page, checkout path, source file or screenshot in the request.
 */
export function openaiStyles({ model = 'gpt-4.1-mini' } = {}) {
  return async function generate({ brief, slots, index }) {
    const key = process.env.OPENAI_API_KEY
    if (!key) throw Error('Set OPENAI_API_KEY for the Vite process before generating.')
    if (!slots.length) throw Error('Name an editable style slot first.')
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(60000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        store: false,
        max_output_tokens: 1600,
        instructions:
          'Propose one distinct visual treatment using Tailwind CSS 3. Return only changed slot keys and complete space-separated static class strings. Keep layout accessible. Never include code, URLs, markup, arbitrary values, new assets or external dependencies. Use only keys from the provided slots.',
        input: JSON.stringify({ brief, slots, alternative: index + 1 }),
        text: {
          format: {
            type: 'json_schema',
            name: 'repick_styles',
            strict: true,
            schema: {
              type: 'object',
              additionalProperties: false,
              required: ['changes'],
              properties: {
                changes: {
                  type: 'array',
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['key', 'classes'],
                    properties: {
                      key: { type: 'string', enum: slots.map((s) => s.key) },
                      classes: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    })
    if (!response.ok) throw Error('Generation failed with HTTP ' + response.status)
    const result = await response.json()
    const output = result.output
      ?.flatMap((item) => item.content || [])
      .find((part) => part.type === 'output_text')
    if (result.status !== 'completed' || !output)
      throw Error('The generator did not return a complete design.')
    const { changes } = JSON.parse(output.text)
    if (!Array.isArray(changes) || !changes.length)
      throw Error('The generator returned no changes.')
    const styles = Object.create(null)
    for (const { key, classes } of changes) {
      if (
        !slots.some((slot) => slot.key === key) ||
        key in styles ||
        typeof classes !== 'string' ||
        !/^[\w .:/%-]+$/.test(classes)
      )
        throw Error('Invalid generated style.')
      styles[key] = classes
    }
    return styles
  }
}
