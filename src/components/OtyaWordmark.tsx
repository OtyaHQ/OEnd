/** Shared Otya wordmark and the exact owner-approved transparent mark. */
export function OtyaWordmark({ className = '' }: { className?: string }) {
  return <span className={`inline-flex items-center gap-1.5 font-black tracking-[-.075em] leading-none text-[color:var(--cosmos-text-primary)] text-[30px] ${className}`}>
    <img src="/brand/otya-master-mark.webp" alt="" aria-hidden="true" width={38} height={38} className="shrink-0 object-contain" />
    Otya
  </span>
}
