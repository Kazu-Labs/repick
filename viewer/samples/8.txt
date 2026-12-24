import { useState } from 'react'
import {
  Compass,
  Heart,
  Plus,
  X,
  CalendarDays,
  MapPin,
  Clock3,
  ArrowLeft,
  Check,
} from 'lucide-react'

const initial = [
  ['Breakfast at Casa e Bottega', 'Café', '08:30'],
  ['Spiaggia Grande', 'Beach', '10:00'],
  ['Boat to Li Galli', 'Excursion', '12:00'],
  ['Lunch at La Sponda', 'Restaurant', '13:30'],
  ['Lemon grove tour', 'Experience', '14:45'],
  ['Fornillo Beach', 'Beach', '16:00'],
  ['Sunset cruise', 'Excursion', '18:00'],
  ['Dinner at Da Vincenzo', 'Restaurant', '20:00'],
  ['Gelato at the harbor', 'Café', '21:30'],
  ['Evening stroll', 'Walk', '22:15'],
].map(([title, type, time], i) => ({ title, type, time, photo: i % 4, saved: i === 0 }))

export default function Trip() {
  const [stops, setStops] = useState(initial)
  const [tab, select] = useState('Itinerary')
  const [profile, toggle] = useState(false)
  const [editing, edit] = useState<number | null>(null)
  function addStop() {
    edit(-1)
  }
  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const base = stops[editing!] || { photo: 2, saved: false }
    const stop = {
      ...base,
      title: String(fields.get('place')),
      type: String(fields.get('type')),
      time: String(fields.get('time')),
    }
    setStops(
      [...stops.filter((_, i) => i !== editing), stop].sort((a, b) => a.time.localeCompare(b.time)),
    )
    edit(null)
    select('Itinerary')
  }
  return (
    <>
      <header className="flex h-[78px] items-center justify-between px-[6%] relative max-sm:h-16">
        <button
          onClick={() => {
            select('Itinerary')
            edit(null)
          }}
          className="flex items-center gap-2 text-[30px] tracking-tighter font-bold max-sm:text-2xl"
        >
          <Compass size={32} strokeWidth={2.4} />
          Roam
        </button>
        <nav className="flex h-full items-center gap-10 sm:absolute sm:left-1/2 sm:-translate-x-1/2 max-sm:gap-4">
          {['Itinerary', 'Saved', 'Trip info'].map((t) => (
            <button
              key={t}
              className="nav"
              aria-current={tab === t}
              onClick={() => {
                select(t)
                edit(null)
              }}
            >
              {t}
            </button>
          ))}
        </nav>
        <button
          className="grid place-items-center rounded-full bg-orange-100 text-orange-950 text-[15px] font-semibold w-10 h-10 max-sm:hidden"
          aria-label="Traveler"
          onClick={() => toggle(!profile)}
        >
          AM
        </button>
        {profile && (
          <div className="absolute right-[5%] top-16 z-10 rounded-xl bg-white shadow-lg p-5">
            Alex Morgan · {stops.length} stops{' '}
            <button aria-label="Close" onClick={() => toggle(false)}>
              <X size={16} />
            </button>
          </div>
        )}
      </header>
      <section data-rewind-id="Cover" className="banner h-[248px] max-sm:h-48">
        <div className="flex items-center gap-2 text-base font-medium max-sm:text-sm">
          <MapPin size={18} /> Italy
        </div>
        <h1
          data-rewind-id="Trip title"
          className="text-[70px] leading-tight font-medium max-sm:text-[40px]"
        >
          Amalfi Coast
        </h1>
        <div className="flex items-center gap-2 text-lg max-sm:text-sm">
          <CalendarDays size={18} />
          June 12 – 18, 2027
        </div>
      </section>
      <main className="mx-auto w-[84%] py-9 max-sm:w-[91%] max-sm:py-6">
        {editing !== null ? (
          <form className="grid gap-4" data-rewind-mask onSubmit={save}>
            <div className="flex items-center justify-between">
              <button type="button" className="flex items-center gap-2" onClick={() => edit(null)}>
                <ArrowLeft size={20} />
                Back
              </button>
              <button className="flex items-center gap-2 bg-stone-900 text-white px-5 py-3 rounded-xl">
                <Check size={18} />
                Save stop
              </button>
            </div>
            <label>
              Place
              <input
                autoFocus
                required
                name="place"
                placeholder="Where to?"
                defaultValue={stops[editing]?.title}
              />
            </label>
            <label>
              Category
              <input required name="type" defaultValue={stops[editing]?.type || 'Sightseeing'} />
            </label>
            <label>
              Time
              <input
                required
                name="time"
                type="time"
                defaultValue={stops[editing]?.time || '09:00'}
              />
            </label>
          </form>
        ) : tab === 'Trip info' ? (
          <section>
            <h2 className="text-3xl font-semibold mb-4">Trip info</h2>
            <p>June 12 – 18, 2027 · Positano, Italy</p>
            <p className="mt-3">7 days · {stops.length} stops planned for the first day</p>
          </section>
        ) : (
          <>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[32px] tracking-tight font-semibold max-sm:text-2xl">
                {tab === 'Itinerary' ? 'Day 1 · Positano' : 'Saved places'}
              </h2>
              <button
                data-rewind-id="Add stop"
                className="flex items-center gap-2 bg-stone-900 text-white rounded-lg px-5 py-3 text-[17px] font-medium max-sm:text-sm max-sm:px-3"
                onClick={addStop}
              >
                <Plus size={20} />
                Add stop
              </button>
            </div>
            {stops.map((stop, i) => {
              if (tab === 'Saved' && !stop.saved) return null
              return (
                <article
                  key={i}
                  data-rewind-id="Stop card"
                  className="flex items-center gap-6 border-b border-stone-200 py-5 max-sm:gap-3"
                >
                  <button
                    className="flex items-center text-left flex-1 gap-5 min-w-0 max-sm:gap-3"
                    onClick={() => edit(i)}
                  >
                    <span
                      data-rewind-id="Photo"
                      className="photo w-[108px] h-[76px] shrink-0 rounded-xl max-sm:w-16 max-sm:h-16"
                      style={{
                        backgroundPosition:
                          (stop.photo % 2 ? 'right' : 'left') +
                          ' ' +
                          (stop.photo > 1 ? 'bottom' : 'top'),
                      }}
                    />
                    <div className="min-w-0">
                      <h3
                        data-rewind-id="Place name"
                        className="text-[21px] font-semibold tracking-tight truncate max-sm:text-base"
                      >
                        {stop.title}
                      </h3>
                      <p className="mt-1 text-[16px] text-stone-500 max-sm:text-xs">
                        {stop.type} · Positano
                      </p>
                    </div>
                    <time className="ml-auto whitespace-nowrap flex items-center gap-2 text-stone-600 max-sm:text-xs">
                      <Clock3 className="max-sm:hidden" size={18} />
                      {stop.time}
                    </time>
                  </button>
                  <button
                    aria-label="Save place"
                    aria-pressed={stop.saved}
                    onClick={() =>
                      setStops(stops.map((s, n) => (n === i ? { ...s, saved: !s.saved } : s)))
                    }
                  >
                    <Heart
                      size={23}
                      fill={stop.saved ? '#ef6353' : 'none'}
                      color={stop.saved ? '#ef6353' : '#777'}
                    />
                  </button>
                </article>
              )
            })}
            {tab === 'Saved' && !stops.some((s) => s.saved) && (
              <p>Tap a heart in your itinerary to save a place.</p>
            )}
          </>
        )}
      </main>
    </>
  )
}
