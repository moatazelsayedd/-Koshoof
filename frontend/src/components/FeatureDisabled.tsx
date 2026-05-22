export default function FeatureDisabled() {
  return (
    <div className="empty-state" style={{ minHeight: '50vh' }}>
      <h2 style={{ fontSize: 'var(--font-lg)', fontWeight: 600, marginBottom: 8 }}>
        هذه الميزة غير مفعلة في خطتك الحالية
      </h2>
      <p style={{ color: 'var(--color-text-muted)', fontSize: 'var(--font-sm)' }}>
        تواصل مع الدعم لترقية باقة الترخيص وتفعيل هذه الميزة.
      </p>
    </div>
  )
}
