import { FILLED, Hero, LOOSE } from '@/components/store/hero';
import { HeroSlider } from '@/components/store/hero-slider';
import { Sections } from '@/components/store/home-section';
import { offerText } from '@/components/store/price';
import { money } from '@/lib/format';
import { getStore, inFitting, inPreview } from '@/lib/store';

export default async function Home() {
  const store = await getStore();
  const look = store.appearance;
  const lines = [
    ...store.offers.map(offerText),
    ...(store.free_shipping_above_cents ? [`Free shipping on orders above ${money(store.free_shipping_above_cents)}`] : []),
  ];
  const many = look.hero_slides.length > 0;
  const first = (
    <Hero
          first
          slide={many}
          title={look.hero_title}
          name={store.name}
          at="hero_"
          styles={look.hero_styles}
          text={look.hero_text}
          photo={look.hero_image_url}
          layout={look.hero_layout}
          more={look.hero_more_images}
          wide={look.hero_wide}
          button={{ text: look.hero_button_text, url: look.hero_button_url }}
        >
          {lines.length > 0 && (
            <ul className="mt-4 space-y-1 text-sm sm:text-base">
              {lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </Hero>
  );
  return (
    <div className="sections">
      <section
        data-part="hero"
        data-section="banner"
        data-layout={look.hero_layout}
        data-band={(look.hero_wide && FILLED.includes(look.hero_layout)) || undefined}
        className={look.hero_wide ? (FILLED.includes(look.hero_layout) ? 'band' : 'band px-4 sm:px-6') : undefined}
        aria-roledescription={many ? 'carousel' : undefined}
        aria-label={many ? 'Highlights' : undefined}
      >
        {many ? (
          <HeroSlider still={inPreview() || inFitting()} wide={look.hero_wide} edge={look.hero_wide && FILLED.includes(look.hero_layout)} under={LOOSE.includes(look.hero_layout) || look.hero_layout === 'side'} beside={look.hero_layout.startsWith('halves')}>
            {first}
            {look.hero_slides.map((s, i) => (
              <Hero
                key={i}
                slide
                title={s.title}
                at={`hero_slides.${i}.`}
                styles={look.hero_styles}
                text={s.text}
                photo={s.image_url}
                layout={look.hero_layout}
                wide={look.hero_wide}
                button={{ text: s.button_text, url: s.button_url }}
              />
            ))}
          </HeroSlider>
        ) : (
          first
        )}
      </section>
      <Sections sections={look.home_sections} store={store} />
    </div>
  );
}
