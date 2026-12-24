import { createServer } from 'vite'
import { sizes } from '../plugin/render.mjs'
import { read } from '../plugin/source.mjs'
import { writeFileSync, mkdirSync } from 'node:fs'
const original = read('.')
const buttons = [
  'bg-stone-100 text-stone-900 rounded-md',
  'bg-stone-800 text-white rounded-full',
  'bg-orange-600 text-white rounded-full',
  'bg-emerald-800 text-white rounded-full',
  'bg-stone-800 text-white rounded-md',
  'bg-orange-600 text-white rounded-lg',
  'bg-blue-600 text-white rounded-full',
  'bg-stone-900 text-white rounded-lg',
]
const banners = [
  'banner h-[160px] grayscale',
  'banner h-[200px] mx-[5%] rounded-xl',
  'banner h-[206px] sepia',
  'banner h-[235px] grayscale',
  'banner h-[180px]',
  'banner h-[244px] mx-[5%] rounded-xl',
  'banner h-[210px]',
  'banner h-[248px]',
]
const dir = 'viewer/samples'
mkdirSync(dir, { recursive: true })
const server = await createServer({ server: { port: 3202 } })
await server.listen()
try {
  for (let i = 0; i < 8; i++) {
    let source = original.replace(buttons[7], buttons[i]).replace(banners[7], banners[i])
    if (i < 5)
      source = source
        .replace('onClick={addStop}', 'onClick={()=>edit(0)}')
        .replace(/>\s*Add stop\s*</, '>Edit day<')
    if (i < 3)
      source = source
        .replace('text-[21px] font-semibold', 'editorial text-[23px] font-medium')
        .replace('text-[70px]', 'text-[58px] font-sans')
        .replace('rounded-xl max-sm:w-16', 'rounded-full max-sm:w-16')
    if (i === 4 || i === 5)
      source = source.replace(
        'border-b border-stone-200 py-5',
        'border border-stone-200 p-4 mb-4 rounded-2xl',
      )
    writeFileSync(dir + '/' + (i + 1) + '.txt', source)
    await Promise.all(
      sizes.map(async ([w]) => {
        const { items, image } = await server.repick.render(source, w)
        writeFileSync(dir + '/' + (i + 1) + '-' + w + '.jpg', image)
        writeFileSync(dir + '/' + (i + 1) + '-' + w + '.json', JSON.stringify(items))
      }),
    )
    console.log(i + 1)
  }
} finally {
  await server.close()
}
