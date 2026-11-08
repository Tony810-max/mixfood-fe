import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import { useLanguage, useUiText } from '@/contexts/LanguageContext';
import { INFORMATION_RESTAURANT, ROUTES } from '@/utils/const';
import interior from '@/assets/restaurant-interior.jpg';

const dishes = [
  { image: '/images/tomyum-hs.webp', name: 'Tom Yum', description: 'Bright, sour and spicy.', href: ROUTES.MENU_ITEMS.TOM_YUM },
  { image: '/images/pad-thai.webp', name: 'Pad Thai', description: 'A little sweet. A little tangy.', href: ROUTES.MENU_ITEMS.PAD_THAI },
  { image: '/images/son-tam.webp', name: 'Som Tam', description: 'Fresh crunch, Thai character.', href: ROUTES.MENU_ITEMS.SOM_TAM },
  { image: '/images/xoi-xoai.webp', name: 'Mango Sticky Rice', description: 'A sweet way to stay a little longer.', href: ROUTES.MENU_ITEMS.DESSERTS },
];

export default function AboutPage() {
  const ui = useUiText();
  const { t } = useLanguage();
  return <div className="flex min-h-dvh flex-col bg-background text-foreground">
    <Header />
    <main className="min-w-0 flex-1 pt-16 md:pt-20">
      <section className="page-container grid grid-cols-1 items-center gap-8 py-10 md:py-16 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16" aria-labelledby="about-title">
        <div className="min-w-0">
          <p className="mb-4 text-sm font-medium text-brass-strong">{ui('About Mix Food')}</p>
          <h1 id="about-title" className="max-w-xl text-balance font-serif text-5xl font-semibold leading-[1.08] tracking-tight text-primary md:text-7xl">{ui('Thai flavours. Shared moments.')}</h1>
          <p className="mt-6 max-w-md text-lg leading-8 text-muted-foreground">{ui('A table for your favourite people. A taste of Thailand, right here in Da Nang.')}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg"><Link to={ROUTES.MENU}>{t.viewMenu}<ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link to={ROUTES.BOOKING}>{t.reserveTable}</Link></Button>
          </div>
        </div>
        <figure className="min-w-0">
          <img src={interior} alt={ui('The dining space at Mix Food')} width={1200} height={1000} className="aspect-[6/5] w-full rounded-2xl object-cover" />
          <figcaption className="mt-3 flex flex-wrap justify-between gap-2 text-sm text-muted-foreground"><span>{ui('A place to gather')}</span><span>{ui('Da Nang, Vietnam')}</span></figcaption>
        </figure>
      </section>
      <section className="bg-primary py-12 text-primary-foreground md:py-16" aria-labelledby="thai-food">
        <div className="page-container grid grid-cols-1 items-center gap-5 md:grid-cols-2 md:gap-16">
          <h2 id="thai-food" className="font-serif text-3xl font-semibold md:text-4xl">{ui('Thai food in Da Nang')}</h2>
          <p className="max-w-xl text-lg leading-8">{ui('Sour, spicy, salty, sweet. Explore the flavours together, one shared plate at a time.')}</p>
        </div>
      </section>
      <section className="page-container py-14 md:py-24" aria-labelledby="about-dishes">
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <h2 id="about-dishes" className="max-w-xl font-serif text-3xl font-semibold text-primary md:text-5xl">{ui('Find your next favourite.')}</h2>
          <Link to={ROUTES.MENU} className="inline-flex min-h-11 items-center gap-2 text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{ui('Explore the Thai food menu')}<ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:gap-x-6 lg:grid-cols-4">
          {dishes.map((dish) => <Link key={dish.name} to={dish.href} className="group min-w-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4">
            <div className="overflow-hidden rounded-2xl bg-secondary"><img src={dish.image} alt={ui(dish.name)} width={600} height={750} loading="lazy" decoding="async" className="aspect-[4/5] w-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.03]" /></div>
            <div className="mt-4 flex items-center justify-between gap-2"><h3 className="font-serif text-lg font-semibold text-primary sm:text-2xl">{ui(dish.name)}</h3><ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" /></div>
            <p className="mt-2 leading-6 text-muted-foreground">{ui(dish.description)}</p>
          </Link>)}
        </div>
      </section>
      <section className="bg-secondary py-12 md:py-16" aria-labelledby="about-visit">
        <div className="page-container grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-20">
          <img src="/images/set-lau.webp" alt={ui('A Thai hotpot meal to share')} width={900} height={700} loading="lazy" className="aspect-[4/3] w-full rounded-2xl object-cover" />
          <div className="min-w-0">
            <h2 id="about-visit" className="font-serif text-3xl font-semibold text-primary md:text-5xl">{ui('Good food. Your people.')}<br />{ui('See you at Mix Food.')}</h2>
            <p className="mt-5 text-lg leading-8 text-muted-foreground">{ui('Come for lunch, linger over dinner. We will save a place for your next get-together.')}</p>
            <dl className="mt-6 space-y-4 text-sm leading-6">
              <div><dt className="font-semibold">{ui('Address')}</dt><dd>{INFORMATION_RESTAURANT.address}</dd></div>
              <div><dt className="font-semibold">{ui('Working hours')}</dt><dd>{t.hoursValue}</dd></div>
            </dl>
            <Button asChild size="lg" className="mt-7"><Link to={ROUTES.BOOKING}>{t.reserveTable}<ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link></Button>
          </div>
        </div>
      </section>
      <section className="page-container grid grid-cols-1 gap-8 py-14 md:grid-cols-2 md:gap-16 md:py-20" aria-labelledby="about-questions">
        <h2 id="about-questions" className="font-serif text-3xl font-semibold text-primary">{ui('Frequently asked questions')}</h2>
        <div className="space-y-3">
          <details className="rounded-xl bg-card p-5"><summary className="min-h-6 cursor-pointer font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{ui('How do I ask about allergies or spice levels?')}</summary><p className="mt-3 leading-7 text-muted-foreground">{ui('Tell our team about allergies and your preferred spice level before ordering.')}</p></details>
          <details className="rounded-xl bg-card p-5"><summary className="min-h-6 cursor-pointer font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{ui('How can I share feedback?')}</summary><div className="mt-3 flex flex-wrap gap-x-5"><Link className="inline-flex min-h-11 items-center text-primary underline underline-offset-4" to={ROUTES.FEEDBACK_FOOD}>{ui('Food feedback')}</Link><Link className="inline-flex min-h-11 items-center text-primary underline underline-offset-4" to={ROUTES.FEEDBACK_WEBSITE}>{ui('Website feedback')}</Link></div></details>
        </div>
      </section>
    </main>
    <Footer />
  </div>;
}
