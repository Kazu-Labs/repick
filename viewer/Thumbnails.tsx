import { Pin, Ellipsis } from 'lucide-react'
import { type Version, time, version, image } from './api'

type Props = {
  filtered: Version[]
  current: number
  active: number
  width: number
  height: number
  branch?: string
  jump: (id: number) => void
  manage: (v: Version) => void
}
export function Thumbnails({
  filtered,
  current,
  active,
  width,
  height,
  branch,
  jump,
  manage,
}: Props) {
  return filtered.map((v) => (
    <div className={'card ' + (v.id === active ? 'active' : '')} key={v.id}>
      <button
        className="tile"
        aria-current={v.id === active}
        title={version(v.id) + ' · ' + time(v) + ' · ' + width + ' × ' + height + ' · ' + v.branch}
        onClick={() => jump(v.id)}
      >
        <div className="thumb" style={{ aspectRatio: '1200/660' }}>
          <img loading="lazy" alt="" src={image(v)} className={width === 390 ? 'mobile' : ''} />
          {!!v.pin && <Pin className="pin" />}
        </div>
        <div className="caption">
          {version(v.id)}
          {v.id === current && <em>Current</em>}
          <small>
            {v.name || (v.branch !== 'sample' && v.branch !== branch ? v.branch : time(v))}
          </small>
        </div>
      </button>
      <button
        className="more"
        title={'Manage ' + version(v.id)}
        onClick={() => {
          manage(v)
        }}
      >
        <Ellipsis />
      </button>
    </div>
  ))
}
