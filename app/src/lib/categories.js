export const colors = { sage: 'Шалфей', olive: 'Оливковый', jade: 'Нефрит', sand: 'Песок', rose: 'Роза', sky: 'Небо', lavender: 'Лаванда', peach: 'Персик', mint: 'Мята', teal: 'Бирюза', clay: 'Глина', plum: 'Слива' }
export const icons = { leaf: 'Лист', book: 'Книга', sun: 'Солнце', home: 'Дом', heart: 'Сердце', drop: 'Капля', briefcase: 'Портфель', star: 'Звезда', dumbbell: 'Гантель', music: 'Музыка', palette: 'Палитра', apple: 'Яблоко', moon: 'Луна', wallet: 'Кошелёк', chat: 'Сообщение', target: 'Цель' }
export const categoryClasses = { sage: 'bg-category-sage', olive: 'bg-category-olive', jade: 'bg-category-jade', sand: 'bg-category-sand', rose: 'bg-category-rose', sky: 'bg-category-sky', lavender: 'bg-category-lavender', peach: 'bg-category-peach', mint: 'bg-category-mint', teal: 'bg-category-teal', clay: 'bg-category-clay', plum: 'bg-category-plum' }

// Возвращает допустимое оформление или прежнее оформление по умолчанию.
export function categoryStyle(category, appearance) {
  const saved = Object.hasOwn(appearance.categoryStyles, category) ? appearance.categoryStyles[category] : {}
  return { color: Object.hasOwn(colors, saved.color) ? saved.color : 'sage', icon: Object.hasOwn(icons, saved.icon) ? saved.icon : ['Обучение', 'Саморазвитие'].includes(category) ? 'book' : category === 'Работа и бизнес' ? 'briefcase' : 'leaf' }
}
