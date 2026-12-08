import editorialPhoto from './home-editorial.webp'

export default function HomeHero({ headingRef, children }) {
  return (
    <section className="home-hero relative isolate flex items-end overflow-hidden bg-[#342620] text-[#fff6e9]" aria-labelledby="home-heading">
      <img
        src={editorialPhoto}
        width="1536"
        height="1024"
        fetchPriority="high"
        alt="Two people wearing casual layers in a brick courtyard"
        className="absolute inset-0 -z-20 size-full object-cover object-[64%_center] md:object-[center_43%]"
      />
      <div className="home-hero-shade absolute inset-0 -z-10" aria-hidden="true" />
      <div className="mx-auto w-full max-w-7xl px-5 pt-36 pb-8 sm:px-10 sm:pb-12 lg:pb-16">
        <h1
          id="home-heading"
          ref={headingRef}
          tabIndex={-1}
          className="max-w-[12ch] font-serif text-[clamp(3rem,7vw,7rem)] leading-[0.92] tracking-[-0.065em]"
        >
          Your shopping in one place
        </h1>
        <div className="mt-6 flex flex-wrap gap-3">{children}</div>
      </div>
    </section>
  )
}
