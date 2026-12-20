import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, BookOpenCheck, BriefcaseBusiness, Building2, Check, ChevronDown,
  CircleHelp, Heart, HeartHandshake, House, MapPin, MessageCircle,
  PackageCheck, ShieldCheck, Sparkles, UsersRound, UserRoundCheck, Wrench,
} from 'lucide-react'
import { communityApi, type CommunityRecord } from '../../features/communities/community.api'
import { opportunityApi, type OpportunityRecord } from '../../features/opportunities/opportunity.api'

const faqs = [
  { question: 'What is CommunityLink?', answer: 'CommunityLink is a platform being built to help people discover communities, opportunities, practical support and useful services in Uganda and beyond.' },
  { question: 'Who can join?', answer: 'People interested in participating in supportive, respectful communities can get started. Individual community membership requirements may vary.' },
  { question: 'How does membership approval work?', answer: 'Some communities may review a request or require an invitation before approving membership. Each community can explain its process when you apply.' },
  { question: 'Can I create a community?', answer: 'Community creation is part of the platform vision. Availability and any requirements will be shared when this feature is ready.' },
  { question: 'How can I request help?', answer: 'Members will be able to describe a support need and share it with the relevant community. Requests should only include information the member is comfortable sharing.' },
  { question: 'How does private communication work?', answer: 'Private communication should happen with the other person’s consent. CommunityLink is designed to support respectful contact and reporting.' },
  { question: 'Is membership free?', answer: 'Membership pricing has not been established. Any fees or free access terms will be published clearly before they apply.' },
]

function SectionHeading({ eyebrow, title, description, light = false }: { eyebrow: string; title: string; description: string; light?: boolean }) {
  return <div className={`section-heading${light ? ' section-heading-light' : ''}`}><p className="section-eyebrow">{eyebrow}</p><h2>{title}</h2><p>{description}</p></div>
}

export function FeaturedCommunities() {
  const [communities, setCommunities] = useState<CommunityRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  useEffect(() => { let active = true; void communityApi.discover({}).then((items) => { if (active) setCommunities(items.slice(0, 4)) }).catch(() => { if (active) setError(true) }).finally(() => { if (active) setLoading(false) }); return () => { active = false } }, [])
  return <section className="section communities-section" id="communities"><div className="section-container">
    <SectionHeading eyebrow="Find your people" title="Good things grow in community." description="Discover spaces to connect around shared interests, goals and the things that matter to you." />
    {communities.length ? <div className="community-grid">{communities.map((community) => <article className="community-card" key={community.id}><div className="community-cover"><span className="community-category category-lavender">{community.category.name}</span></div><div className="community-body"><h3>{community.name}</h3><p>{community.description}</p><Link className="text-link" to={`/communities/${community.id}`}>Explore community <ArrowRight size={16} /></Link></div></article>)}</div> : <p className={error ? 'landing-data-empty landing-data-error' : 'landing-data-empty'} role={error ? 'alert' : 'status'}>{loading ? 'Loading communities…' : error ? 'Communities are temporarily unavailable. Please try again.' : 'No public communities are available yet. Check back soon.'}</p>}
    <div className="section-action"><Link className="button button-outline" to="/communities">Explore Communities <ArrowRight size={18} /></Link></div>
  </div></section>
}

export function OpportunitiesSection() {
  const [opportunities, setOpportunities] = useState<OpportunityRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  useEffect(() => { let active = true; void opportunityApi.discover({ page: 1, pageSize: 3 }).then((result) => { if (active) setOpportunities(result.items) }).catch(() => { if (active) setError(true) }).finally(() => { if (active) setLoading(false) }); return () => { active = false } }, [])
  return <section className="section opportunities-section" id="opportunities"><div className="section-container">
    <SectionHeading eyebrow="Make your next move" title="Find a next step that fits." description="Explore opportunities to work, learn and build a business — shared with the communities they serve." />
    {opportunities.length ? <div className="opportunity-grid">{opportunities.map((item) => <Link className="opportunity-card" to={`/opportunities/${item.id}`} key={item.id}><div className="opportunity-icon tone-purple"><BriefcaseBusiness /></div><div className="opportunity-content"><span className="opportunity-type">{item.category.label}</span><h3>{item.title}</h3><p className="opportunity-org">{item.organisationName}</p><div className="opportunity-meta"><span><MapPin size={15} />{item.location || 'Location flexible'}</span><span><Building2 size={15} />{item.workArrangement.replace('_', ' ').toLowerCase()}</span></div></div><ArrowRight className="opportunity-arrow" size={19} /></Link>)}</div> : <p className={error ? 'landing-data-empty landing-data-error' : 'landing-data-empty'} role={error ? 'alert' : 'status'}>{loading ? 'Loading opportunities…' : error ? 'Opportunities are temporarily unavailable. Please try again.' : 'No opportunities are available yet. Check back soon.'}</p>}
    <div className="section-action"><Link className="button button-primary" to="/opportunities">Explore Opportunities <ArrowRight size={18} /></Link></div>
  </div></section>
}
export function CommunitySupport() {
  return <section className="support-section" id="support"><div className="support-inner"><div className="support-photo"><img src="https://images.unsplash.com/photo-1531206715517-5c0ba140b2b8?auto=format&fit=crop&w=1100&q=85" alt="Community members working together around a table" loading="lazy" /><div className="support-photo-caption"><HeartHandshake /><span>Small acts of support<br />can move us forward.</span></div></div>
    <div className="support-copy"><p className="section-eyebrow">A little help can mean a lot</p><h2>When we show up for each other, everyone can move forward.</h2><p className="support-intro">CommunityLink is designed to make it easier to ask for help with dignity — and offer what you can, when you can.</p>
      <ul className="support-list"><li><span><BookOpenCheck /></span><div><strong>Education</strong><small>Learning materials, guidance and mentorship</small></div></li><li><span><House /></span><div><strong>Household support</strong><small>Practical help for everyday needs</small></div></li><li><span><UserRoundCheck /></span><div><strong>Professional assistance</strong><small>Skills, advice and a helping hand</small></div></li><li><span><PackageCheck /></span><div><strong>Resource sharing</strong><small>Useful items shared within communities</small></div></li></ul>
      <div className="support-actions"><a className="button button-primary" href="#get-started">Request Help <Heart size={17} /></a><a className="button button-outline" href="#services">Offer Support <ArrowRight size={17} /></a></div>
    </div></div></section>
}

export function HowItWorks() {
  const steps = [
    { icon: UsersRound, title: 'Discover a community', text: 'Find a space that matches your interests, needs or goals.' },
    { icon: MessageCircle, title: 'Apply or get invited', text: 'Send a request to join or follow an invitation from a community.' },
    { icon: Check, title: 'Complete approval', text: 'Follow that community’s membership review and approval process.' },
    { icon: HeartHandshake, title: 'Take part and grow', text: 'Participate, share opportunities and support people around you.' },
  ]
  return <section className="section how-section" id="how-it-works"><div className="section-container"><SectionHeading eyebrow="Your journey starts here" title="Four steps to find your place." description="A simple path from discovering a community to making a difference together." />
    <div className="steps-grid">{steps.map(({ icon: Icon, title, text }, i) => <article className="step-card" key={title}><div className="step-top"><span className="step-icon"><Icon /></span><span className="step-number">0{i + 1}</span></div><h3>{title}</h3><p>{text}</p>{i < steps.length - 1 && <ArrowRight className="step-connector" aria-hidden="true" />}</article>)}</div>
  </div></section>
}

export function TrustAndSafety() {
  const items = [
    { icon: UserRoundCheck, title: 'Membership approval', text: 'Communities can review requests and set their own joining process.' },
    { icon: ShieldCheck, title: 'Progressive verification', text: 'Verification can build over time; it does not guarantee every member or opportunity.' },
    { icon: Heart, title: 'Privacy comes first', text: 'Share only what you choose, and keep personal details out of public posts.' },
    { icon: MessageCircle, title: 'Communication by consent', text: 'Private contact should be welcome to both people, with clear ways to report concerns.' },
    { icon: CircleHelp, title: 'Reporting and moderation', text: 'Community standards and moderation help people raise concerns and address harmful behaviour.' },
  ]
  return <section className="trust-section" id="trust"><div className="section-container"><div className="trust-layout"><div className="trust-intro"><p className="section-eyebrow">Built for mutual respect</p><h2>Trust grows when people feel safe.</h2><p>We want communities to be welcoming, useful and accountable. Clear expectations help members make informed choices as they connect.</p><a className="text-link" href="#faq">Read common questions <ArrowRight size={16} /></a></div><div className="trust-points">{items.map(({ icon: Icon, title, text }, i) => <article className="trust-point" key={title}><span className="trust-point-icon"><Icon /></span><div><h3>{title}</h3><p>{text}</p></div><span className="trust-point-index">0{i + 1}</span></article>)}</div></div></div></section>
}

export function ServicesResources() {
  const offerings = [
    { icon: Wrench, label: 'Find professionals', text: 'Discover people offering skills and services in your community.', tone: 'orange' },
    { icon: PackageCheck, label: 'Exchange resources', text: 'Share, lend, borrow or find useful items close to home.', tone: 'green' },
    { icon: Sparkles, label: 'Share your skills', text: 'Offer your experience and help someone take a next step.', tone: 'purple' },
  ]
  return <section className="section services-section" id="services"><div className="section-container"><div className="services-heading"><SectionHeading eyebrow="What we can do together" title="Useful skills. Shared resources. Stronger ties." description="Bring what you know, find what you need and make everyday community connections count." /><a className="button button-outline" href="#get-started">Explore services <ArrowRight size={17} /></a></div>
    <div className="services-layout"><div className="services-art"><div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" /><div className="art-center"><UsersRound /></div><span className="art-bubble bubble-wrench"><Wrench /></span><span className="art-bubble bubble-package"><PackageCheck /></span><span className="art-bubble bubble-heart"><HeartHandshake /></span><span className="art-bubble bubble-check"><Check /></span><p>Good things<br /><strong>circulate.</strong></p></div><div className="service-list">{offerings.map(({ icon: Icon, label, text, tone }) => <article className="service-item" key={label}><span className={`service-icon tone-${tone}`}><Icon /></span><div><h3>{label}</h3><p>{text}</p></div><ArrowRight size={18} /></article>)}</div></div>
  </div></section>
}

export function CommunityImpact() {
  return <section className="impact-section" id="impact"><div className="impact-inner"><div className="impact-copy"><p className="section-eyebrow">A shared vision</p><h2>Every connection can open a door.</h2><p>We’re building toward a future where trusted communities make it easier to find opportunity, ask for support and contribute your skills.</p><a href="#communities" className="button impact-button">Be part of it <ArrowRight size={18} /></a></div><div className="impact-visual"><div className="impact-photo impact-photo-main"><img src="https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=900&q=80" alt="Colleagues exchanging ideas in a team meeting" loading="lazy" /></div><div className="impact-photo impact-photo-small"><img src="https://images.unsplash.com/photo-1517486808906-6ca8b3f04846?auto=format&fit=crop&w=500&q=80" alt="Friends spending time together outdoors" loading="lazy" /></div><div className="impact-note"><span><HeartHandshake /></span><strong>Opportunity<br />Support<br />Belonging</strong></div><span className="impact-spark impact-spark-one">✳</span><span className="impact-spark impact-spark-two">✦</span></div></div></section>
}

export function FrequentlyAskedQuestions() {
  const [open, setOpen] = useState<number | null>(0)
  return <section className="section faq-section" id="faq"><div className="section-container faq-layout"><div className="faq-intro"><p className="section-eyebrow">Good to know</p><h2>Questions, answered.</h2><p>Here are a few things people often want to know before joining a community.</p><a className="faq-contact" href="mailto:?subject=CommunityLink%20question">Still curious? Get in touch <ArrowRight size={16} /></a></div><div className="faq-list">{faqs.map(({ question, answer }, i) => <article className={`faq-item${open === i ? ' faq-open' : ''}`} key={question}><button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}><span>{question}</span><ChevronDown size={19} /></button>{open === i && <p>{answer}</p>}</article>)}</div></div></section>
}

export function FinalCallToAction() {
  return <section className="final-cta" id="join"><div className="final-cta-inner"><span className="final-cta-icon"><UsersRound /></span><div><p className="section-eyebrow">Your community is waiting</p><h2>Let’s make more possible, together.</h2><p>Find your people. Share what you can. Grow together.</p></div><div className="final-cta-actions"><a className="button cta-white" href="#communities">Join CommunityLink <ArrowRight size={18} /></a><a className="button cta-ghost" href="#communities">Explore Communities</a></div></div></section>
}
