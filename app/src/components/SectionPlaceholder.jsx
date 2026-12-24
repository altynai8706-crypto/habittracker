import { Card, CardContent, CardHeader, CardTitle } from './ui/card'

// Обозначает раздел следующего шага без выдуманной статистики или записей.
export default function SectionPlaceholder({ id, title, children }) {
  return <section id={id} className="min-w-0 scroll-mt-8">
    <Card className="h-full rounded-2xl">
      <CardHeader><CardTitle><h2>{title}</h2></CardTitle></CardHeader>
      <CardContent className="text-sm leading-relaxed text-muted-foreground">{children}</CardContent>
    </Card>
  </section>
}
