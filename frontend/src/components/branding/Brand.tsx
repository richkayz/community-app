type BrandProps = { light?: boolean }

export function Brand({ light = false }: BrandProps) {
  return <a className={`brand${light ? ' brand-light' : ''}`} href="/" aria-label="CommunityLink home">
    <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
    <span className="brand-copy"><strong>Community<span>Link</span></strong><small>Connect • Support • Grow Together</small></span>
  </a>
}
