import volleyball from './gallery/volleyball.webp'
import picnic from './gallery/picnic.webp'
import parcels from './gallery/parcels.webp'
import suitcase from './gallery/suitcase.webp'
import gardenSelfie from './gallery/garden-selfie.webp'
import pizzaTable from './gallery/pizza-table.webp'
import poolside from './gallery/poolside.webp'
import poolsideCamera from './gallery/poolside-camera.webp'
import coconut from './gallery/coconut.webp'
import runningUphill from './gallery/running-uphill.webp'
import jumpRope from './gallery/jump-rope.webp'
import groupPortrait from './gallery/group-portrait.webp'
import banner from './gallery/the-daily-picks-banner.webp'

const photographs = [
  { src: jumpRope, alt: 'Three friends skipping rope in a garden', position: '51% center' },
  { src: volleyball, alt: 'Friends playing volleyball on a lawn', position: '66% center' },
  { src: picnic, alt: 'A woman in a polka-dot shirt beside a red cooler', position: '54% center' },
  { src: parcels, alt: 'Two people carrying a stack of parcels at a doorway', position: '65% center' },
  { src: suitcase, alt: 'Open suitcase packed with shirts, shoes, and travel accessories', position: '58% center' },
  { src: gardenSelfie, alt: 'Two friends in summer shirts taking a photo outside', position: '57% center' },
  { src: pizzaTable, alt: 'Three friends sharing pizza around a blue table', position: '54% center' },
  { src: poolside, alt: 'A swimmer and a woman in a green printed outfit by a pool', position: '66% center' },
  { src: poolsideCamera, alt: 'A woman in yellow layers holding a camera by a pool', position: '63% center' },
  { src: coconut, alt: 'A man in a pale blue shirt holding a coconut', position: '52% center' },
  { src: runningUphill, alt: 'Three friends in patterned shirts running up a grassy hill', position: '53% center' },
  { src: groupPortrait, alt: 'A low-angle portrait of three friends in casual clothing', position: '54% center' },
  { src: banner, alt: 'A cloth banner reading Out of Ideas, go, shop now, The Daily Picks', position: '50% center' },
]

export default function HomeHero({ headingRef }) {
  return (
    <>
      <h1 id="home-heading" ref={headingRef} tabIndex={-1} className="sr-only">The Daily Picks</h1>
      {photographs.map(({ src, alt, position }, index) => (
        <div key={src} className="home-photograph">
          <img
            src={src}
            alt={alt}
            width="1500"
            height="1000"
            fetchPriority={index === 0 ? 'high' : undefined}
            loading={index === 0 ? 'eager' : 'lazy'}
            style={{ '--photo-position': position }}
          />
        </div>
      ))}
    </>
  )
}
