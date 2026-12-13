import { Link } from 'react-router-dom'
import authHeroPoster from '../assets/hero/bredesign-hero-poster.webp'
import { Car, ClipboardList, Gauge, MapPin, Sparkles, Users } from 'lucide-react'
import '@/styles-customer-app.css'

/**
 * Split auth shell: Hakum cinematic blue + light form (ops login).
 * `variant="customer"` switches to the dark customer-app sheet (styles-customer-app.css `.hakum-auth--app`).
 */
export default function HakumAuthShell({
  kicker = 'Hakum Auto Care — Customer account',
  title,
  subtitle,
  bullets = [],
  children,
  footerLinks,
  variant = 'default',
}) {
  return (
    <main
      className={`hakum-auth${variant === 'customer' ? ' hakum-auth--app' : ''}`}
      style={{ '--hakum-auth-img': `url(${authHeroPoster})` }}
    >
      <aside className="hakum-auth-brand">
        <Link className="hakum-auth-wordmark" to="/home" aria-label="Hakum Auto Care home">
          <img src="/branding/hakum-lw-ow.png" alt="" width="92" height="52" />
          <span>
            HAKUM<small>AUTO CARE</small>
          </span>
        </Link>
        <div className="hakum-auth-brand-body">
          <h1>{title}</h1>
          <p>{subtitle}</p>
          {bullets.length > 0 && (
            <ul className="hakum-auth-bullets">
              {bullets.map(({ icon: Icon, text }) => (
                <li key={text}>
                  <span>
                    <Icon size={16} />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="hakum-auth-brand-foot">{kicker}</p>
      </aside>
      <section className="hakum-auth-panel">
        <div className="hakum-auth-panel-inner">{children}</div>
        {footerLinks ? <div className="hakum-auth-panel-foot">{footerLinks}</div> : null}
      </section>
    </main>
  )
}

export const CUSTOMER_AUTH_BULLETS = [
  { icon: Sparkles, text: 'Track visits, plates, and service history' },
  { icon: Car, text: 'See active bookings and live queue load' },
  { icon: MapPin, text: 'Find your nearest Hakum branch' },
]

export const TEAM_AUTH_BULLETS = [
  { icon: Gauge, text: 'Run the live queue and crew assignments' },
  { icon: ClipboardList, text: 'Ticket, check, and hand off for payment' },
  { icon: Users, text: 'Staff, Team Lead, Admin, and Super Admin' },
]
