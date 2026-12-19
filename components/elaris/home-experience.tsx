"use client";

import { usePortalTheme } from "@/components/portal-theme";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, Luggage, Sparkles, UsersRound } from "lucide-react";
import useEmblaCarousel from "embla-carousel-react";
import { formatMoney } from "@/lib/pricing/money";
import type { PromotionRecord } from "@/lib/promotions/engine";
import type { RoomTypeRecord } from "@/lib/reservations/engine";

interface HomeExperienceProps {
  roomTypes: RoomTypeRecord[];
  promotions: PromotionRecord[];
  defaultCheckIn: string;
  defaultCheckOut: string;
}

const interiors = [
  { image: "room-family-suite", label: "Family suite", alt: "Sunlight across the ivory bed and lounge of a family suite" },
  { image: "facility-spa-pool", label: "Thermal pool", alt: "Indoor pool overlooking the mountains" },
  { image: "room-presidential-suite", label: "Presidential suite", alt: "Double-height suite overlooking the city at dusk" },
  { image: "facility-dining", label: "Fine dining", alt: "Tables set for a candlelit dinner" },
  { image: "hero-lobby", label: "The grand lobby", alt: "Chandelier and polished stone in the lobby" },
];

function Gallery() {
  const { dark } = usePortalTheme();
  const gallery = [
    dark
      ? { image: "heritage-dusk", label: "Heritage courtyard", alt: "Lanterns illuminating a courtyard pool at dusk" }
      : { image: "mountain-sunrise", label: "Mountain retreat", alt: "Morning sunlight above the mountain pool" },
    ...interiors,
  ];
  const [active, setActive] = useState(0);
  const [viewport, api] = useEmblaCarousel({ loop: true, duration: 24 });
  useEffect(() => {
    if (!api) return;
    const sync = () => setActive(api.selectedScrollSnap());
    api.on("select", sync);
    return () => { api.off("select", sync); };
  }, [api]);
  function step(direction: number) {
    api?.scrollTo(active + direction, window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  return <section className="stay-gallery" aria-label="Hotel photographs" aria-roledescription="carousel">
    <div className="stay-frame" ref={viewport}>
      <div className="stay-reel">
        {gallery.map(({image, alt}, i) => (
          <div className="stay-slide" key={image} aria-hidden={i !== active}>
            <Image className={i === 0 ? "hero-bg-image" : undefined} src={`/images/elaris/${image}.webp`}
              fill sizes="(max-width: 760px) 1080px, 100vw" alt={alt} priority={i===0} />
          </div>
        ))}
      </div>
    </div>
    <div className="stay-caption">
      <span aria-live="polite" aria-atomic="true"><small>0{active+1} / 0{gallery.length}</small>{gallery[active].label}</span>
      <button aria-label="Previous photograph" onClick={()=>step(-1)}><ArrowLeft /></button>
      <button aria-label="Next photograph" onClick={()=>step(1)}><ArrowRight /></button>
    </div>
  </section>;
}

function SunSeal() {
  return <svg className="sun-seal" viewBox="0 0 100 100" fill="none" stroke="currentColor" aria-hidden="true">
    {Array.from({length:48},(_,i)=><path key={i} d={`M50 30V${i%2 ? 13 : 4}`} transform={`rotate(${i*7.5} 50 50)`}/>)}
    <circle cx="50" cy="50" r="16" />
    <path d="M43 50Q50 49 50 39Q50 49 57 50Q50 51 50 61Q50 51 43 50" fill="currentColor" />
  </svg>;
}

type SuiteFilter = "all" | "couples" | "suites" | "family";

const SUITE_FILTERS: Array<{ id: SuiteFilter; label: string }> = [
  { id: "all", label: "All rooms" },
  { id: "couples", label: "King & Twin" },
  { id: "suites", label: "Skyline Suites" },
  { id: "family", label: "Family & presidential" },
];

function matchesSuiteFilter(room: RoomTypeRecord, filter: SuiteFilter): boolean {
  if (filter === "all") return true;
  if (filter === "couples") return room.id === "deluxe-king" || room.id === "deluxe-twin";
  if (filter === "suites") return room.id === "executive-suite" || room.id === "presidential-suite";
  return room.id === "premium-family-suite" || room.id === "presidential-suite";
}

export function HomeExperience({
  roomTypes,
  promotions,
  defaultCheckIn,
  defaultCheckOut,
}: HomeExperienceProps) {
  const { dark } = usePortalTheme();
  const router = useRouter();
  const [checkIn, setCheckIn] = useState(defaultCheckIn);
  const [checkOut, setCheckOut] = useState(defaultCheckOut);
  const [adults, setAdults] = useState("2");
  const [children, setChildren] = useState("0");
  const [roomTypeId, setRoomTypeId] = useState("");
  const [suiteFilter, setSuiteFilter] = useState<SuiteFilter>("all");

  function handleAvailabilitySubmit(e: FormEvent) {
    e.preventDefault();
    const qs = new URLSearchParams({
      checkIn,
      checkOut,
      adults,
      children,
      ...(roomTypeId ? { roomTypeId } : {}),
    });
    router.push(`/reserve?${qs.toString()}`);
  }

  const filteredRooms = roomTypes.filter((rt) => matchesSuiteFilter(rt, suiteFilter));
  const lowestDemoNightly = roomTypes.reduce<number | null>((acc, r) => {
    if (r.weekdayNightlyMinor === null) return acc;
    return acc === null ? r.weekdayNightlyMinor : Math.min(acc, r.weekdayNightlyMinor);
  }, null);

  const nights = Math.round((Date.parse(checkOut)-Date.parse(checkIn))/86400000);
  const nextNight = checkIn ? new Date(Date.parse(checkIn)+86400000).toISOString().slice(0,10) : defaultCheckOut;
  return (
    <div className="edition">
      <section className="resort-hero" aria-labelledby="elaris-hero-heading">
        <div className="resort-copy">
          <p className="folio">{dark ? "The heritage collection" : "The mountain collection"}</p>
          <h1 id="elaris-hero-heading">{dark ? "A city" : "Above"}<br/><em>{dark ? "in bloom." : "it all."}</em></h1>
          <a className="text-action" href="#suites-heading">Explore the suites <ArrowUpRight /></a>
        </div>
        <Gallery />
        {dark && <SunSeal />}
        <div className="resort-search">
          <form aria-label="Find your stay" className="booking-line" onSubmit={handleAvailabilitySubmit}>
            <label>Check-in<input id="home-checkin" type="date" min={defaultCheckIn} value={checkIn} required
              onChange={e=>{const v=e.target.value; setCheckIn(v); if(v && v >= checkOut) setCheckOut(new Date(Date.parse(v)+86400000).toISOString().slice(0,10));}}/></label>
            <label>Check-out<input id="home-checkout" type="date" min={nextNight} required value={checkOut} onChange={e=>setCheckOut(e.target.value)}/></label>
            <label>Adults<select id="home-adults" value={adults} onChange={e=>setAdults(e.target.value)}>
              {[1,2,3,4,5,6].map(n=><option key={n}>{n}</option>)}</select></label>
            <label>Children<select id="home-children" value={children} onChange={e=>setChildren(e.target.value)}>
              {[0,1,2,3,4].map(n=><option key={n}>{n}</option>)}</select></label>
            <label>Room type<select id="home-roomtype" value={roomTypeId} onChange={e=>setRoomTypeId(e.target.value)}>
              <option value="">All rooms</option>
              {roomTypes.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
            </select></label>
            <button className="ink-action"><CalendarDays/>Check availability</button>
          </form>
        </div>
      </section>

      <aside className="recovery-band demo-entry" aria-label="Left-Behind Box evaluator demo">
        <div className="folio-icon"><Luggage size={35} strokeWidth={1.3}/></div>
        <div className="recovery-title"><p>Left-Behind Box</p><h2>AI lost &amp; found</h2></div>
        <p className="recovery-copy">Compare a fictional guest report with a found item and decide what to check next.</p>
        <Link href="/register">Try Lost &amp; Found Demo <ArrowUpRight/></Link>
      </aside>

      <section className="edition-width collection" aria-labelledby="suites-heading">
        <p className="folio">Accommodation</p>
        <div className="section-heading"><h2 id="suites-heading">Rooms &amp; suites</h2>
          <Link className="text-action" href="/rooms">All rooms <ArrowUpRight/></Link>
        </div>
        <div className="resort-details">
          <span>{nights > 0 ? `${nights} night${nights === 1 ? "" : "s"} · ` : ""}
            {lowestDemoNightly !== null ? `Demo rates from ${formatMoney(lowestDemoNightly,"PKR")} per night` : "Choose your dates"}</span>
          <Link className="text-action" href="/reserve?mode=ai"><Sparkles/>AI concierge</Link>
        </div>
        <div className="suite-options" role="group" aria-label="Filter suite categories">
          {SUITE_FILTERS.map(f=><button key={f.id} type="button" aria-pressed={suiteFilter===f.id}
            onClick={()=>setSuiteFilter(f.id)}>{f.label}</button>)}
        </div>
        <div className="collection-grid">
          {filteredRooms.map(room=><article key={room.id}>
            <Link className="room-cover" href={`/rooms/${room.slug}`} aria-label={`View ${room.name}`}>
              <Image src={room.heroImage} alt={room.name} fill sizes="(max-width: 640px) 100vw, 45vw" />
              <span><ArrowUpRight/></span>
            </Link>
            <div className="room-heading"><h3><Link href={`/rooms/${room.slug}`}>{room.name}</Link></h3>
              <span><UsersRound size={16}/> Up to {room.maxOccupancy}</span></div>
            <p>{room.bedConfiguration} {room.weekdayNightlyMinor !== null && <> · From {formatMoney(room.weekdayNightlyMinor,room.currency)} / night</>}</p>
            <Link className="text-action" href={`/reserve?${new URLSearchParams({roomTypeId:room.id,checkIn,checkOut,adults,children})}`}>Plan a stay <ArrowRight/></Link>
          </article>)}
        </div>
        {!filteredRooms.length && <p role="status">No rooms to show here. <Link href="/rooms">Browse all rooms</Link></p>}
      </section>

      {promotions.length > 0 && <section className="seasonal" aria-labelledby="offers-heading">
        <div className="edition-width">
          <div className="section-heading"><h2 id="offers-heading">Special offers</h2><Link className="text-action" href="/offers">All offers <ArrowUpRight/></Link></div>
          <div className="offer-list">
            {promotions.map(p=><article key={p.id}><small>{p.code}</small><h3>{p.name}</h3><p>{p.tagline}</p><p>{p.termsSummary}</p>
              <Link className="text-action" href={`/reserve?promo=${encodeURIComponent(p.code)}`}>Use offer <ArrowRight/></Link>
            </article>)}
          </div>
        </div>
      </section>}
      <section aria-label="Explore Élaris" className="edition-width experiences">
        {["Dining","Spa & wellness"].map((title,i)=><Link key={title} href="/facilities">
          <Image src={`/images/elaris/facility-${i ? "spa-pool" : "dining"}.webp`} alt="" fill sizes="(max-width:640px) 100vw, 45vw"/>
          <span>{title}<ArrowUpRight/></span></Link>)}
      </section>
      <section className="guest-care" aria-label="Guest lost and found">
        <h2>Left something behind?</h2>
        <p>Tell our team what you’re missing. Staff verify ownership before returning an item.</p>
        <div className="stay-links"><Link href="/report" className="ink-action">Report a lost item <ArrowRight/></Link>
          <Link href="/report/status" className="text-action">Check status <ArrowUpRight/></Link></div>
      </section>
    </div>
  );
}
