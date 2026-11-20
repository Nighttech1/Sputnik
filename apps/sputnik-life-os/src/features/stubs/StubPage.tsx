export function StubPage({ title }: { title: string }) {
  return (
    <div style={{ padding: '24px 0' }}>
      <h1
        style={{
          fontFamily: 'var(--font-display)',
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          fontSize: 20,
        }}
      >
        {title}
      </h1>
      <p style={{ color: 'var(--muted)', maxWidth: '48ch' }}>
        Экран в очереди миграции Flutter → React (следующие волны после Objectives).
      </p>
    </div>
  )
}
