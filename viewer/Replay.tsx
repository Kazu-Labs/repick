import { useState, useEffect } from 'react'
import { GIFEncoder, quantize, applyPalette } from 'gifenc'
import type { Version, Client } from './Studio'
type Frame = { text: string; image?: string }
function download(name: string, data: Blob) {
  const a = document.createElement('a')
  a.download = name
  a.href = URL.createObjectURL(data)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
function offline(frames: Frame[], vote: boolean) {
  const payload = JSON.stringify(frames).replace(/</g, '\\u003c')
  const html =
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'"><title>Repick review</title><style>body{font:16px system-ui;margin:6vw;color-scheme:light dark;color:CanvasText;background:Canvas}main{display:flex;flex-wrap:wrap;gap:1rem}section{min-width:0;flex:1 1 350px;border:1px solid #8886;border-radius:16px;padding:1rem}pre{white-space:pre-wrap;overflow-wrap:anywhere}button{padding:10px 20px;border-radius:12px;border:none;cursor:pointer}img{max-width:100%;max-height:60vh}</style><h1>Repick · ' +
    (vote ? 'Choose a design' : 'Replay') +
    '</h1><main></main><p role="status"></p><script>' +
    'const frames=' +
    payload +
    ',vote=' +
    vote +
    ';' +
    String.raw`
const main=document.querySelector('main'),status=document.querySelector('p')
let index=0,timer
function element(name,value,parent){const el=document.createElement(name);el.textContent=value;parent.append(el);return el}
function render(){
 main.replaceChildren()
 for(const [i,entry] of (vote?frames:[frames[index]]).entries()){
  const block=element('section','',main)
  if(entry.image)element('img','',block).src=entry.image
  element('pre',entry.text,block)
  if(vote)element('button','Choose '+(i?'B':'A'),block).onclick=()=>{status.textContent='Vote '+(i?'B':'A')+' · Share your choice manually. No data was sent.'}
 }
 if(!vote){
  element('button',timer?'Pause':'Play',main).onclick=()=>{if(timer){clearInterval(timer);timer=null}else{timer=setInterval(step,1600)}render()}
  element('button','Next',main).onclick=step
  status.textContent=(index+1)+' / '+frames.length
 }
}
function step(){index=(index+1)%frames.length;render()}
render()
</script></html>`
  download(
    vote ? 'repick-vote.html' : 'repick-replay.html',
    new Blob([html], { type: 'text/html' }),
  )
}
async function gif(frames: Frame[]) {
  const canvas = document.createElement('canvas')
  canvas.width = 880
  canvas.height = 510
  const ctx = canvas.getContext('2d')!
  const encoder = GIFEncoder()
  for (const [i, f] of frames.entries()) {
    ctx.fillStyle = '#1c1d20'
    ctx.fillRect(0, 0, 880, 510)
    ctx.fillStyle = '#fc7659'
    ctx.font = '600 23px system-ui'
    ctx.fillText('Repick', 30, 42)
    ctx.fillStyle = '#b8b9bb'
    ctx.font = '17px system-ui'
    ctx.fillText(i + 1 + ' / ' + frames.length, 785, 41)
    ctx.fillStyle = '#f7f7f7'
    ctx.font = '16px monospace'
    if (f.image) {
      const img = new Image()
      img.src = f.image
      await img.decode()
      const scale = Math.min(814 / img.width, 410 / img.height)
      ctx.drawImage(img, (880 - img.width * scale) / 2, 65, img.width * scale, img.height * scale)
    } else
      f.text
        .split('\n')
        .slice(0, 18)
        .forEach((line, n) => {
          ctx.fillStyle = line.startsWith('+')
            ? '#94e5b4'
            : line.startsWith('-')
              ? '#ff9286'
              : '#f7f7f7'
          ctx.fillText(line.slice(0, 84), 30, 84 + n * 22)
        })
    ctx.fillStyle = '#fc7659'
    ctx.fillRect(0, 504, (880 * (i + 1)) / frames.length, 6)
    const pixels = ctx.getImageData(0, 0, 880, 510).data
    const palette = quantize(pixels, 256)
    encoder.writeFrame(applyPalette(pixels, palette), 880, 510, { palette, delay: 1500 })
  }
  encoder.finish()
  download('repick.gif', new Blob([encoder.bytes().buffer], { type: 'image/gif' }))
}
export function Replay({
  versions,
  api,
  warn,
}: {
  versions: Version[]
  api: Client
  warn: (message: string) => void
}) {
  const [ids, choose] = useState(versions.slice(0, 2).map((v) => v.id))
  const [file, path] = useState('')
  const [frames, show] = useState<Frame[]>([])
  const [index, select] = useState(0)
  const [playing, play] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => select((i) => (i + 1) % frames.length), 1500)
    return () => clearInterval(timer)
  }, [playing, frames])
  async function prepare() {
    setBusy(true)
    try {
      const output: Frame[] = []
      const selected = versions.filter((v) => ids.includes(v.id)).reverse()
      for (const v of selected) {
        const row = await api<{
          from?: { text?: string; status?: number; image?: string }
          files: { name: string }[]
        }>('compare', { id: v.id, target: v.id })
        const name = file.trim()
        const text =
          name && row.files.some((f) => f.name === name)
            ? (await api<{ old: { text: string } }>('compare', { id: v.id, target: v.id, name }))
                .old.text
            : ''
        const lines = [
          name ? text || '(empty or absent)' : v.summary,
          row.from?.status !== undefined ? 'Status ' + row.from.status : '',
          row.from?.text,
        ].filter(Boolean)
        output.push({ text: lines.join('\n').slice(0, 6000), image: row.from?.image })
      }
      if (output.filter((f) => f.image).length > 8) throw Error('Choose at most eight images.')
      show(output)
    } catch (e) {
      warn((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  if (!frames.length)
    return (
      <>
        <p>
          Choose 2–12 saved versions. Include a relative file path for a code replay, or leave it
          blank for change summaries. Results include output and attached images. Review each frame
          before sharing.
        </p>
        <input
          className="border"
          value={file}
          placeholder="Optional file, e.g. src/app.py"
          aria-label="Replay file"
          onChange={(e) => path(e.target.value)}
        />
        <div className="cliplist">
          {versions.map((v) => (
            <label key={v.id}>
              <input
                type="checkbox"
                checked={ids.includes(v.id)}
                onChange={(e) =>
                  choose(e.target.checked ? [...ids, v.id] : ids.filter((i) => i !== v.id))
                }
              />
              #{v.id} · {v.label}
            </label>
          ))}
        </div>
        <button
          className="solid"
          onClick={prepare}
          disabled={ids.length < 2 || ids.length > 12 || busy}
        >
          Preview replay
        </button>
      </>
    )
  const frame = frames[index]
  return (
    <>
      <div className="actions">
        <button
          onClick={() => {
            play(false)
            show([])
            select(0)
          }}
        >
          Back
        </button>
        <button onClick={() => play(!playing)}>{playing ? 'Pause' : 'Play'}</button>
        <button onClick={() => select((index + 1) % frames.length)}>Next</button>
        {index + 1} / {frames.length}
      </div>
      {frame.image && <img className="replay" src={frame.image} alt="Selected screenshot" />}
      <pre>{frame.text}</pre>
      <p>
        HTML contains up to 6,000 characters per frame and full images. GIFs show each image or the
        first 18 lines. Blind voting omits version labels. Check the content for identifying
        details.
      </p>
      <div className="actions">
        <button className="border" onClick={() => offline(frames, false)}>
          Replay HTML
        </button>
        {frames.length === 2 && (
          <button className="border" onClick={() => offline(frames, true)}>
            Blind vote HTML
          </button>
        )}
        <button
          className="solid"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            gif(frames)
              .catch((e) => warn(e.message))
              .finally(() => setBusy(false))
          }}
        >
          Save GIF
        </button>
      </div>
    </>
  )
}
