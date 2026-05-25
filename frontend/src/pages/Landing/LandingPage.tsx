import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import './LandingPage.css'

const sections = ['features', 'numbers', 'contact'] as const

export default function LandingPage() {
  const [scrolled, setScrolled] = useState(false)
  const [showContact, setShowContact] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <div dir="rtl">
      {/* ── Navigation ─────────────────────────────────────── */}
      <nav className={`lp-nav${scrolled ? ' scrolled' : ''}`}>
        <div className="lp-nav-inner">
          <div className="lp-logo">
            <div className="lp-logo-dot" />
            كُشُوف || Koshoof
          </div>

          <ul className="lp-nav-links">
            <li><a href="#features" onClick={e => { e.preventDefault(); scrollTo('features') }}>المميزات</a></li>
            <li><a href="#numbers" onClick={e => { e.preventDefault(); scrollTo('numbers') }}>الأرقام</a></li>
            <li><a href="#contact" onClick={e => { e.preventDefault(); setShowContact(true) }}>اتواصل معانا</a></li>
          </ul>

          <div className="lp-nav-actions">
            <Link to="/login" className="btn btn-ghost">تسجيل الدخول</Link>
            <Link to="/login" className="btn btn-primary">ابدأ الآن</Link>
          </div>
        </div>
      </nav>

      {/* ── Hero ───────────────────────────────────────────── */}
      <section className="lp-hero">
        <div className="lp-hero-bg">
          <div className="lp-hero-grid" />
        </div>
        <div className="lp-hero-content">
          <div className="lp-hero-badge">نظام إدارة متكامل</div>
          <h1>التحكم الكامل في إدارة مركزك التعليمي</h1>
          <p>
            منصة متكاملة لإدارة الحضور والرسوم الدراسية والتقارير والتواصل مع أولياء الأمور.
            صممت للمعلمين والمراكز التعليمية لتوفير الوقت وزيادة الكفاءة.
          </p>
          <div className="lp-hero-actions">
            <Link to="/login" className="btn btn-primary">ابدأ النسخة التجريبية</Link>
            <a href="#features" className="btn btn-secondary" onClick={e => { e.preventDefault(); scrollTo('features') }}>
              عرض المميزات
            </a>
          </div>
          <p className="lp-hero-note">لا يتطلب بطاقة ائتمان · تجربة مجانية كاملة</p>
        </div>
      </section>

      {/* ── Trust bar ────────────────────────────────────────── */}
      <div className="lp-trust">
        <div className="lp-trust-inner">
          <div className="lp-trust-item">
            <strong>يدير أكثر من ٥٠٠٠</strong> طالب
          </div>
          <div className="lp-trust-dot" />
          <div className="lp-trust-item">
            <strong>أكثر من ٢٠٠</strong> مركز تعليمي
          </div>
          <div className="lp-trust-dot" />
          <div className="lp-trust-item">
            <strong>ملايين</strong> عمليات الحضور
          </div>
          <div className="lp-trust-dot" />
          <div className="lp-trust-item">
            <strong>دعم فني</strong> على مدار الساعة
          </div>
        </div>
      </div>

      {/* ── Core Capabilities ────────────────────────────────── */}
      <section id="features" className="lp-section lp-caps">
        <div className="lp-section-inner">
          <span className="lp-section-label">إمكانيات المنصة</span>
          <h2 className="lp-section-title">كل ما تحتاجه لإدارة مركزك التعليمي</h2>
          <p className="lp-section-sub">
            أدوات متكاملة تغطي جميع جوانب الإدارة من الحضور والرسوم إلى التقارير والتواصل
          </p>
          <div className="lp-caps-grid">
            <div className="lp-cap">
              <h3>الحضور والتتبع</h3>
              <p>تسجيل الحضور بمسح رمز QR أو يدويا مع تحديث فوري للحالة</p>
              <ul>
                <li>مسح QR سريع بدون لمس</li>
                <li>تسجيل يدوي للحالات الاستثنائية</li>
                <li>تقارير حضور يومية وأسبوعية</li>
              </ul>
            </div>
            <div className="lp-cap">
              <h3>الإدارة المالية</h3>
              <p>تتبع الرسوم الدراسية والمدفوعات وإصدار الإيصالات تلقائيا</p>
              <ul>
                <li>متابعة حالة كل طالب ماليا</li>
                <li>إشعارات تذكير بالرسوم المستحقة</li>
                <li>تقارير مالية شاملة</li>
              </ul>
            </div>
            <div className="lp-cap">
              <h3>التواصل والتقارير</h3>
              <p>إشعارات فورية لأولياء الأمور عبر تلغرام وتقارير أداء متكاملة</p>
              <ul>
                <li>إشعارات غياب وحضور فورية</li>
                <li>تقارير الدرجات والامتحانات</li>
                <li>نظام الاعتراضات والطعون</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ── Deep Features ────────────────────────────────────── */}
      <section className="lp-section lp-features">
        <div className="lp-section-inner">
          <div className="lp-feature-block">
            <div className="lp-feature-text">
              <h3>حضور دقيق بدون احتكاك</h3>
              <p>
                يمسح الطالب رمز QR الخاص به عند الدخول ويتم تسجيل الحضور تلقائيا.
                يمكن للمعلم أيضا تسجيل الحضور يدويا للحالات التي لا يتوفر فيها الهاتف.
              </p>
              <ul className="lp-cap" style={{ padding: 0 }}>
                <li>متوافق مع جميع الهواتف الذكية</li>
                <li>يعمل بدون إنترنت في وضع تسجيل الحضور</li>
                <li>تحديث فوري للوالدين عبر تلغرام</li>
              </ul>
            </div>
            <div className="lp-feature-visual">
              <div className="lp-preview">
                <div className="lp-preview-header">
                  <div className="lp-preview-dot" />
                  <div className="lp-preview-dot" />
                  <div className="lp-preview-dot" />
                </div>
                <div className="lp-preview-body" style={{ alignItems: 'center', gap: '1rem' }}>
                  <div className="lp-preview-qr">
                    {Array.from({ length: 25 }).map((_, i) => (
                      <div key={i} className={Math.random() > 0.5 ? 'dark' : 'light'} />
                    ))}
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 'var(--font-xs)', fontWeight: 600, color: 'var(--color-text)' }}>رمز الحضور</div>
                    <div style={{ fontSize: 'var(--font-xs)', color: 'var(--color-text-muted)' }}>امسح الرقم لتسجيل الدخول</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lp-feature-block">
            <div className="lp-feature-text">
              <h3>متابعة مالية شفافة</h3>
              <p>
                سجل الرسوم والمدفوعات لكل طالب مع إشعارات تلقائية عند الاستحقاق.
                يعرف ولي الأمر دائما وضع ابنه المالي دون الحاجة للاتصال بالمعلم.
              </p>
              <ul className="lp-cap" style={{ padding: 0 }}>
                <li>إصدار إيصالات رقمية فورية</li>
                <li>تذكير تلقائي بالرسوم المستحقة</li>
                <li>تقارير مالية قابلة للتصدير</li>
              </ul>
            </div>
            <div className="lp-feature-visual">
              <div className="lp-preview">
                <div className="lp-preview-header">
                  <div className="lp-preview-dot" />
                  <div className="lp-preview-dot" />
                  <div className="lp-preview-dot" />
                </div>
                <div className="lp-preview-body">
                  <div className="lp-preview-row">
                    <span>الرسوم المتبقية</span>
                    <div className="lp-preview-bar partial" style={{ maxWidth: 80 }} />
                  </div>
                  <div className="lp-preview-row">
                    <span>المدفوع</span>
                    <div className="lp-preview-bar filled" style={{ maxWidth: 120 }} />
                  </div>
                  <div className="lp-preview-row">
                    <span>إجمالي المستحقات</span>
                    <div className="lp-preview-bar partial" style={{ maxWidth: 60 }} />
                  </div>
                  <div className="lp-preview-row">
                    <span>المتبقي</span>
                    <div className="lp-preview-bar" style={{ maxWidth: 40 }} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lp-feature-block">
            <div className="lp-feature-text">
              <h3>تواصل فوري مع أولياء الأمور</h3>
              <p>
                يرسل النظام إشعارات تلغرام فورية عند تسجيل الحضور أو الغياب أو إضافة درجات جديدة.
                يبقي ولي الأمر على اطلاع دائم دون تدخل من المعلم.
              </p>
              <ul className="lp-cap" style={{ padding: 0 }}>
                <li>إشعارات حضور وغياب فورية</li>
                <li>تقارير دورية لأداء الطالب</li>
                <li>استقبال الاعتراضات إلكترونيا</li>
              </ul>
            </div>
            <div className="lp-feature-visual">
              <div className="lp-preview-notif">
                <div className="lp-preview-notif-icon">ت</div>
                <div className="lp-preview-notif-text">
                  <strong>تلغرام</strong>
                  <span>تم تسجيل حضور أحمد في حصة الرياضيات</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Numbers ──────────────────────────────────────────── */}
      <section id="numbers" className="lp-section lp-numbers">
        <div className="lp-section-inner">
          <span className="lp-section-label">بالإحصاءات</span>
          <h2 className="lp-section-title">منصة تعتمد عليها المؤسسات التعليمية</h2>
          <div className="lp-numbers-grid">
            <div className="lp-num-item">
              <span className="lp-num-value">+٥٠٠٠</span>
              <span className="lp-num-label">طالب مسجل</span>
            </div>
            <div className="lp-num-item">
              <span className="lp-num-value">+٢٠٠</span>
              <span className="lp-num-label">مركز تعليمي</span>
            </div>
            <div className="lp-num-item">
              <span className="lp-num-value">+٢م</span>
              <span className="lp-num-label">عملية حضور</span>
            </div>
            <div className="lp-num-item">
              <span className="lp-num-value">٩٩٫٩٪</span>
              <span className="lp-num-label">نسبة الاستقرار</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────── */}
      <section id="contact" className="lp-section lp-cta">
        <div className="lp-section-inner">
          <h2>ابدأ في تنظيم مركزك التعليمي اليوم</h2>
          <p>انضم إلى أكثر من ٢٠٠ مركز تعليمي يستخدمون كُشُوف || Koshoof لتوفير الوقت وزيادة الكفاءة</p>
          <Link to="/login" className="btn btn-primary">ابدأ النسخة التجريبية مجانا</Link>
        </div>
      </section>

      {/* ── Footer ───────────────────────────────────────────── */}
      <footer className="lp-footer">
        <div className="lp-footer-inner">
          <div className="lp-footer-start">
            <div className="lp-logo" style={{ fontSize: 'var(--font-base)', position: 'static', transform: 'none' }}>
              <div className="lp-logo-dot" style={{ width: 8, height: 8 }} />
              كُشُوف || Koshoof
            </div>
            <span className="lp-footer-copy">جميع الحقوق محفوظة لـ كُشُوف || Koshoof</span>
          </div>
          <ul className="lp-footer-links">
            <li><a href="#features" onClick={e => { e.preventDefault(); scrollTo('features') }}>المميزات</a></li>
            <li><a href="#numbers" onClick={e => { e.preventDefault(); scrollTo('numbers') }}>الأرقام</a></li>
            <li><Link to="/login">تسجيل الدخول</Link></li>
          </ul>
        </div>
      </footer>

      {showContact && (
        <div
          onClick={() => setShowContact(false)}
          style={{
            position: 'fixed', inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 9999
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: 'white', borderRadius: '16px',
              padding: '32px', minWidth: '320px',
              direction: 'rtl', textAlign: 'right',
              position: 'relative'
            }}
          >
            <button
              onClick={() => setShowContact(false)}
              style={{
                position: 'absolute', top: '12px', left: '12px',
                background: 'none', border: 'none',
                fontSize: '20px', cursor: 'pointer'
              }}
            >✕</button>
            <h2 style={{ color: '#16a34a', marginBottom: '24px' }}>
              اتواصل معانا
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ fontSize: 'var(--font-base)', color: 'var(--color-text)' }}>
                <strong>المطور:</strong> <span style={{ color: 'var(--color-text-muted)' }}>معتز السيد</span>
              </div>
              <div style={{ fontSize: 'var(--font-base)', color: 'var(--color-text)' }}>
                <strong>واتساب:</strong> <span style={{ color: 'var(--color-text-muted)' }}>01147720515</span>
              </div>
              <div style={{ fontSize: 'var(--font-base)', color: 'var(--color-text)' }}>
                <strong>إيميل:</strong> <span style={{ color: 'var(--color-text-muted)' }}>moatazpro13@gmail.com</span>
              </div>
              <div style={{ fontSize: 'var(--font-base)', color: 'var(--color-text)' }}>
                <strong>تليجرام:</strong> <span style={{ color: 'var(--color-text-muted)' }}>@moataz_el_sayedd</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
