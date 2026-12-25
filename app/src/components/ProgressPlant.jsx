// Рисует локальное растение с ростом по доле выполненных привычек.
export default function ProgressPlant({ percent, full, miniature = false }) {
  const growth = .42 + percent / 100 * .58
  return <svg viewBox="0 0 240 240" className={miniature ? 'size-16' : 'mx-auto w-full max-w-64'} aria-hidden="true">
    {full && <circle cx="120" cy="100" r="88" className="fill-secondary transition-all motion-reduce:transition-none" />}
    <g style={{ transform: `translate(0, ${180 * (1 - growth)}px) scale(1, ${growth})`, transformOrigin: '120px 0' }} className="text-primary transition-transform duration-700 motion-reduce:transition-none">
      <path d="M120 184 Q112 115 123 40" fill="none" stroke="currentColor" strokeWidth="8" strokeLinecap="round" />
      {[0, 1, 2, 3, 4, 5].map(index => <ellipse key={index} cx={index % 2 === 0 ? 98 : 144} cy={150 - index * 18} rx="29" ry="13" transform={`rotate(${index % 2 === 0 ? 30 : -30} ${index % 2 === 0 ? 98 : 144} ${150 - index * 18})`} fill="currentColor" style={{ opacity: index < Math.round(percent / 100 * 6) ? 1 : .25 }} className="transition-opacity duration-700 motion-reduce:transition-none" />)}
      {full && <g className="fill-primary">{[0, 72, 144, 216, 288].map(angle => <ellipse key={angle} cx="120" cy="23" rx="9" ry="15" transform={`rotate(${angle} 120 40)`} />)}<circle cx="120" cy="40" r="8" className="fill-on-primary" /></g>}
    </g>
    <path d="M83 181 H157 L147 224 H93 Z" className="fill-secondary stroke-outline" strokeWidth="2" />
  </svg>
}
