import { Leaf, BookOpen, Sun, House, Heart, Droplet, BriefcaseBusiness, Star, Dumbbell, Music, Palette, Apple, Moon, Wallet, MessageCircle, Target } from 'lucide-react'
import { categoryClasses } from '../lib/categories.js'

const symbols = { leaf: Leaf, book: BookOpen, sun: Sun, home: House, heart: Heart, drop: Droplet, briefcase: BriefcaseBusiness, star: Star, dumbbell: Dumbbell, music: Music, palette: Palette, apple: Apple, moon: Moon, wallet: Wallet, chat: MessageCircle, target: Target }

// Показывает категорию с локальной иконкой и контрастной подписью.
export default function CategoryBadge({ category, style }) {
  const Icon = symbols[style.icon] ?? Leaf
  return <span className={`inline-flex max-w-full items-center gap-2 rounded-lg p-2 text-sm text-on-surface ${categoryClasses[style.color]}`}><Icon className="size-4 shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{category}</span></span>
}
