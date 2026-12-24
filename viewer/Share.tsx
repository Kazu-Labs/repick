import { useState } from 'react'
import { Download } from 'lucide-react'
import { download, image, version, type Version } from './api'

async function frame(v: Version) {
  const response = await fetch(image(v))
  if (!response.ok) throw Error('Version unavailable. Refresh the page and try again.')
  const blob = await response.blob()
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(Error('Could not read the image.'))
    reader.onload = () => resolve(String(reader.result))
    reader.readAsDataURL(blob)
  })
  if (!/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(data) || !Number.isInteger(v.id))
    throw Error('Invalid snapshot.')
  return { id: version(v.id), data }
}

// Only validated image bytes and generated version numbers go into the offline file.
function reviewPage(frames: Awaited<ReturnType<typeof frame>>[]) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Repick · Design review</title><style>
:root{color-scheme:light dark;font:16px system-ui}body{margin:0 auto;padding:4vw;max-width:1250px}header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
h1{letter-spacing:-.04em;font-size:26px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(370px,100%),1fr));gap:24px}
button{font:inherit;padding:9px 14px;border:1px solid #9996;border-radius:9px;cursor:pointer}section{display:grid;gap:12px}img{width:100%;display:block}div{overflow:auto;border-radius:12px;max-height:62vh;border:1px solid #9996}
#reel{display:none;max-width:960px;margin:auto}textarea{width:100%;font:inherit;box-sizing:border-box;padding:12px;border-radius:10px}p{line-height:1.5}
</style><header><h1>Repick · Design review</h1><button id="toggle">Play timeline</button></header>
<p id="hint">Pick a favorite to reveal the version numbers. Nothing is sent automatically.</p>
<main></main><div id="reel"><img alt="Design timeline"></div><p id="label"></p>
<textarea aria-label="Feedback" rows="3" placeholder="Add feedback, then copy this text to the designer."></textarea>
<script>
const versions=${JSON.stringify(frames)};
const main=document.querySelector('main'),reel=document.getElementById('reel'),label=document.querySelector('#label'),toggle=document.querySelector('#toggle'),note=document.querySelector('textarea');
const order=versions.slice();
for(let k=order.length-1;k>0;k--){const j=Math.floor(Math.random()*(k+1));[order[j],order[k]]=[order[k],order[j]]}
order.forEach((v,i)=>{
const part=document.createElement('section'),box=document.createElement('div'),img=new Image(),pick=document.createElement('button');
img.src=v.data;img.alt='Option '+(i+1);pick.textContent='Pick '+String.fromCharCode(65+i);
pick.onclick=()=>{main.querySelectorAll('button').forEach((b,n)=>b.textContent=(i===n?'Favorite · ':'Choose ')+order[n].id);note.value='My pick is '+v.id+'. '+note.value.replace(/^My pick is V[0-9]+. /,'');note.focus()};
box.append(img);part.append(box,pick);main.append(part)});
let timer,index=0;
function advance(){const v=versions[index++%versions.length];reel.firstChild.src=v.data;label.textContent=v.id}
toggle.onclick=()=>{if(timer){clearInterval(timer);timer=null;reel.style.display='none';main.style.display='grid';label.textContent='';toggle.textContent='Play timeline'}
else{main.style.display='none';reel.style.display='block';index=0;advance();timer=setInterval(advance,1600);toggle.textContent='Back to voting'}};
</script></html>`
}

export function Share({ versions }: { versions: Version[] }) {
  const [ids, select] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, warn] = useState('')
  const chosen = versions.filter((v) => ids.includes(v.id))
  async function save() {
    setBusy(true)
    try {
      download('repick-review.html', reviewPage(await Promise.all(chosen.map(frame))))
    } catch (e) {
      warn((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <h2>Share a review</h2>
      <p>
        Choose 2–8 screenshots for an offline vote and a playable timeline. The HTML file includes
        full-page images and version numbers. Check for private content before sharing.
      </p>
      <div className="gallery">
        {versions.map((v) => (
          <button
            key={v.id}
            disabled={busy || (!ids.includes(v.id) && ids.length === 8)}
            aria-pressed={ids.includes(v.id)}
            onClick={() =>
              select(ids.includes(v.id) ? ids.filter((id) => id !== v.id) : [...ids, v.id])
            }
          >
            <img src={image(v)} alt="" />
            {version(v.id)}
          </button>
        ))}
      </div>
      {error && <span role="alert">{error}</span>}
      <button className="primary" disabled={chosen.length < 2 || busy} onClick={save}>
        <Download />
        Download review ({chosen.length})
      </button>
    </>
  )
}
