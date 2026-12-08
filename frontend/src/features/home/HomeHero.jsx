import courtyard from './home-editorial.webp'
import cafe from './home-cafe.webp'
import layers from './home-layers.webp'

const photographs = [
  { src: courtyard, alt: 'Two people in casual layers walking through a brick courtyard', position: '64% center' },
  { src: cafe, alt: 'Friends in striped shirts having tea in a sunlit cafe', position: '52% center' },
  { src: layers, alt: 'Folded denim, knits, and leather shoes on a wooden bench', position: '50% center' },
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
            width="1536"
            height="1024"
            fetchPriority={index === 0 ? 'high' : undefined}
            loading={index === 0 ? 'eager' : 'lazy'}
            style={{ '--photo-position': position }}
          />
        </div>
      ))}
    </>
  )
}
