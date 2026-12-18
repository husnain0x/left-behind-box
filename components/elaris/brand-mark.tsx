import Link from "next/link";

export function ElarisMonogram({ size = 34, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 56"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
    >
      {/* Delicate acute accent above the É matching the Élaris reference mark */}
      <path
        d="M29.2 3.5L22.5 9.8"
        stroke="url(#elarisGoldGrad)"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* Refined tall editorial serif E */}
      <path
        d="M11 14H37.5V19.2C36.6 17.5 34.4 16.6 31.2 16.6H19.4V29.5H31.8C33.8 29.5 34.8 28.6 35.4 27V34.6C34.8 33 33.8 32.1 31.8 32.1H19.4V46.6H32C35.2 46.6 37.3 45.4 38.4 43.2V49.4H11V48.2C13.4 47.9 14.3 47 14.3 44.4V19C14.3 16.4 13.4 15.5 11 15.2V14Z"
        fill="url(#elarisGoldGrad)"
      />
      <defs>
        <linearGradient id="elarisGoldGrad" x1="11" y1="4" x2="39" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F0DC9E" />
          <stop offset="48%" stopColor="#D4AF37" />
          <stop offset="100%" stopColor="#B88E2B" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function ElarisBrandWordmark({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5 group" title="Élaris Hotels home">
      <span aria-hidden="true"><ElarisMonogram size={34} /></span>
      <span className="flex flex-col leading-none">
        <span className="elaris-serif text-[1.28rem] font-medium tracking-[0.22em] text-[#F8F4E9] group-hover:text-[#E8CF91] transition-colors">
          ÉLARIS
        </span>
        <span className="text-[0.58rem] font-medium tracking-[0.38em] text-[#C9A96E] mt-1">
          HOTELS
        </span>
      </span>
    </Link>
  );
}
