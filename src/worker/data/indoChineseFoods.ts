import type { Food } from '../../shared/types'

type SeedPortion = {
  label: string
  gramWeight: number
  isDefault?: boolean
}

export type IndoChineseFoodEntry = Omit<Food, 'portions'> & {
  brand: string
  aliases: string
  portions: SeedPortion[]
}

const cleanAliases = (name: string, extra = '') => {
  const base = name.toLowerCase()
  const variants = new Set<string>([base])
  if (base.includes('chilli')) variants.add(base.replace(/chilli/g, 'chili'))
  if (base.includes('schezwan')) variants.add(base.replace(/schezwan/g, 'szechuan'))
  if (base.includes('momos')) variants.add(base.replace(/momos/g, 'momo'))
  if (base.includes('chopsuey')) variants.add(base.replace(/chopsuey/g, 'chop suey'))
  if (base.includes('tum yum')) variants.add(base.replace(/tum yum/g, 'tom yum'))
  if (extra) {
    for (const part of extra.split(',')) {
      const trimmed = part.trim().toLowerCase()
      if (trimmed) variants.add(trimmed)
    }
  }
  return [...variants].join(', ')
}

function soup(
  id: string,
  name: string,
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  aliases = '',
): IndoChineseFoodEntry {
  return {
    id,
    name,
    localName: '',
    brand: '',
    aliases: cleanAliases(name, `${aliases}, indo chinese soup`),
    category: 'Indo-Chinese Soup',
    servingUnit: 'ml',
    servingGrams: 250,
    calories,
    protein,
    carbs,
    fat,
    fiber,
    source: 'seed',
    portions: [
      { label: '1 bowl (250 ml)', gramWeight: 250, isDefault: true },
      { label: '100 ml', gramWeight: 100 },
      { label: '100 g', gramWeight: 100 },
    ],
  }
}

function starter(
  id: string,
  name: string,
  servingGrams: number,
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  portions?: SeedPortion[],
  aliases = '',
): IndoChineseFoodEntry {
  return {
    id,
    name,
    localName: '',
    brand: '',
    aliases: cleanAliases(name, aliases),
    category: 'Indo-Chinese Starter',
    servingUnit: 'serving',
    servingGrams,
    calories,
    protein,
    carbs,
    fat,
    fiber,
    source: 'seed',
    portions: portions ?? [
      { label: `1 serving (${servingGrams} g)`, gramWeight: servingGrams, isDefault: true },
      { label: '1 plate (180 g)', gramWeight: 180 },
      { label: '100 g', gramWeight: 100 },
    ],
  }
}

function gravy(
  id: string,
  name: string,
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  aliases = '',
): IndoChineseFoodEntry {
  return {
    id,
    name,
    localName: '',
    brand: '',
    aliases: cleanAliases(name, aliases),
    category: 'Indo-Chinese Gravy',
    servingUnit: 'serving',
    servingGrams: 220,
    calories,
    protein,
    carbs,
    fat,
    fiber,
    source: 'seed',
    portions: [
      { label: '1 bowl (220 g)', gramWeight: 220, isDefault: true },
      { label: '1 serving (200 g)', gramWeight: 200 },
      { label: '100 g', gramWeight: 100 },
    ],
  }
}

function staple(
  id: string,
  name: string,
  servingGrams: number,
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  aliases = '',
): IndoChineseFoodEntry {
  return {
    id,
    name,
    localName: '',
    brand: '',
    aliases: cleanAliases(name, aliases),
    category: 'Indo-Chinese Rice & Noodles',
    servingUnit: 'serving',
    servingGrams,
    calories,
    protein,
    carbs,
    fat,
    fiber,
    source: 'seed',
    portions: [
      { label: `1 plate (${servingGrams} g)`, gramWeight: servingGrams, isDefault: true },
      { label: '1 bowl (180 g)', gramWeight: 180 },
      { label: '100 g', gramWeight: 100 },
    ],
  }
}

/**
 * 80 Indo-Chinese & Chinese restaurant-style dishes (40 Vegetarian, 40 Non-Vegetarian).
 * Macros are normalized per 100 g / 100 ml with natural meal portion presets.
 */
export const INDO_CHINESE_FOODS: IndoChineseFoodEntry[] = [
  // ========== VEGETARIAN MENU (40) ==========
  // Soups (5)
  soup('ic-veg-manchow-soup', 'Veg Manchow Soup', 45, 1.4, 5.8, 1.8, 0.8),
  soup('ic-veg-hot-sour-soup', 'Veg Hot & Sour Soup', 38, 1.6, 4.5, 1.5, 0.7, 'hot and sour veg soup'),
  soup('ic-sweet-corn-veg-soup', 'Sweet Corn Veg Soup', 52, 1.5, 8.4, 1.4, 0.9),
  soup('ic-veg-clear-soup', 'Veg Clear Soup', 22, 0.8, 3.4, 0.5, 0.6),
  soup('ic-lemon-coriander-veg-soup', 'Lemon Coriander Veg Soup', 24, 0.9, 3.8, 0.5, 0.7),

  // Starters & Appetizers (15)
  starter('ic-veg-manchurian-dry', 'Veg Manchurian Dry', 180, 185, 4.2, 22.0, 8.8, 2.6, [
    { label: '1 serving (180 g)', gramWeight: 180, isDefault: true },
    { label: '6 pieces (180 g)', gramWeight: 180 },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('ic-paneer-chilli-dry', 'Paneer Chilli Dry', 180, 245, 11.5, 12.0, 16.5, 1.4, undefined, 'chilli paneer dry, chili paneer'),
  starter('ic-crispy-honey-chilli-potato', 'Crispy Honey Chilli Potato', 180, 238, 2.8, 34.0, 10.2, 2.2, undefined, 'honey chilli potato'),
  starter('ic-veg-spring-rolls', 'Veg Spring Rolls', 120, 242, 4.5, 28.5, 12.0, 2.1, [
    { label: '2 pieces (120 g)', gramWeight: 120, isDefault: true },
    { label: '1 piece (60 g)', gramWeight: 60 },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('ic-crispy-corn-salt-pepper', 'Crispy Corn Salt & Pepper', 150, 215, 4.4, 26.5, 10.0, 2.4, undefined, 'crispy corn'),
  starter('ic-mushroom-chilli-dry', 'Mushroom Chilli Dry', 180, 148, 4.8, 13.5, 8.2, 1.9, undefined, 'chilli mushroom'),
  starter('ic-gobi-manchurian-dry', 'Gobi Manchurian Dry', 180, 178, 3.8, 21.5, 8.5, 2.5, undefined, 'cauliflower manchurian'),
  starter('ic-paneer-65-chinese', 'Paneer 65 (Chinese Style)', 180, 256, 12.0, 11.5, 17.8, 1.2, undefined, 'paneer 65'),
  starter('ic-crispy-veg-schezwan', 'Crispy Veg in Schezwan Sauce', 180, 192, 3.5, 21.0, 10.4, 2.6, undefined, 'crispy veg'),
  starter('ic-baby-corn-salt-pepper', 'Baby Corn Salt & Pepper', 160, 165, 3.6, 18.5, 8.4, 2.3),
  starter('ic-veg-momos', 'Veg Momos (Steamed / Fried)', 180, 175, 4.6, 27.5, 5.2, 2.0, [
    { label: '6 pieces (180 g)', gramWeight: 180, isDefault: true },
    { label: '1 piece (30 g)', gramWeight: 30 },
    { label: '100 g', gramWeight: 100 },
  ], 'veg steamed momos, veg fried momos, dumplings'),
  starter('ic-paneer-dragon', 'Paneer Dragon', 180, 258, 11.2, 14.5, 17.2, 1.4, undefined, 'dragon paneer'),
  starter('ic-tofu-black-pepper-dry', 'Tofu Black Pepper Dry', 170, 152, 10.8, 6.8, 9.0, 1.5, undefined, 'black pepper tofu'),
  starter('ic-veg-lollipop', 'Veg Lollipop', 160, 218, 4.5, 25.0, 11.0, 2.4, [
    { label: '4 pieces (160 g)', gramWeight: 160, isDefault: true },
    { label: '1 piece (40 g)', gramWeight: 40 },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('ic-stir-fried-asian-greens', 'Stir-Fried Asian Greens', 160, 76, 3.2, 6.4, 4.2, 2.6, [
    { label: '1 serving (160 g)', gramWeight: 160, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ], 'asian greens, bok choy stir fry'),

  // Main Course Gravies (8)
  gravy('ic-veg-manchurian-gravy', 'Veg Manchurian Gravy', 132, 3.1, 15.8, 6.2, 1.8),
  gravy('ic-paneer-chilli-gravy', 'Paneer Chilli Gravy', 188, 8.8, 10.2, 12.4, 1.2, 'chilli paneer gravy'),
  gravy('ic-exotic-veg-hot-garlic', 'Exotic Vegetables in Hot Garlic Sauce', 96, 2.6, 10.8, 4.8, 2.2, 'hot garlic veg gravy'),
  gravy('ic-paneer-schezwan-sauce', 'Paneer in Schezwan Sauce', 196, 8.9, 9.8, 13.5, 1.2, 'schezwan paneer gravy'),
  gravy('ic-mushroom-babycorn-black-bean', 'Mushroom & Baby Corn in Black Bean Sauce', 98, 3.5, 10.4, 4.6, 2.0, 'black bean sauce veg'),
  gravy('ic-tofu-broccoli-oyster-veg', 'Tofu & Broccoli in Oyster-Style Veg Sauce', 112, 7.8, 7.5, 5.6, 2.1, 'tofu broccoli oyster sauce'),
  gravy('ic-sweet-sour-veg', 'Sweet & Sour Vegetables', 118, 2.2, 17.5, 4.4, 1.9, 'sweet and sour vegetables'),
  gravy('ic-mapo-tofu-veg', 'Mapo Tofu (Veg)', 134, 8.4, 6.8, 8.2, 1.4, 'mapo tofu'),

  // Rice & Noodles (12)
  staple('ic-veg-fried-rice', 'Veg Fried Rice', 250, 162, 3.6, 26.8, 4.5, 1.6),
  staple('ic-veg-schezwan-fried-rice', 'Veg Schezwan Fried Rice', 250, 174, 3.7, 27.2, 5.5, 1.7),
  staple('ic-veg-triple-schezwan-rice', 'Veg Triple Schezwan Fried Rice', 320, 182, 4.1, 27.5, 6.2, 1.9, 'triple schezwan rice'),
  staple('ic-veg-burnt-garlic-fried-rice', 'Veg Burnt Garlic Fried Rice', 250, 168, 3.6, 26.5, 5.2, 1.6, 'burnt garlic fried rice'),
  staple('ic-mushroom-corn-fried-rice', 'Mushroom & Corn Fried Rice', 250, 158, 4.0, 25.2, 4.5, 1.8),
  staple('ic-veg-hakka-noodles', 'Veg Hakka Noodles', 250, 166, 4.2, 26.5, 4.8, 1.8, 'hakka noodles, chowmein'),
  staple('ic-veg-schezwan-noodles', 'Veg Schezwan Noodles', 250, 178, 4.3, 26.8, 5.8, 1.9),
  staple('ic-veg-chilli-garlic-noodles', 'Veg Chilli Garlic Noodles', 250, 172, 4.2, 26.2, 5.4, 1.8),
  staple('ic-veg-american-chopsuey', 'Veg American Chopsuey', 300, 176, 3.8, 26.5, 6.0, 1.7),
  staple('ic-veg-singapore-noodles', 'Veg Singapore Noodles', 250, 164, 3.4, 26.8, 4.8, 1.6),
  staple('ic-veg-pan-fried-noodles', 'Veg Pan-Fried Noodles', 280, 168, 4.0, 24.5, 5.8, 1.8),
  staple('ic-veg-pad-thai', 'Veg Pad Thai (Indo-Chinese Style)', 250, 174, 5.8, 25.4, 5.5, 1.9, 'veg pad thai'),

  // ========== NON-VEGETARIAN MENU (40) ==========
  // Soups (5)
  soup('ic-chicken-manchow-soup', 'Chicken Manchow Soup', 56, 4.6, 4.8, 2.0, 0.5),
  soup('ic-chicken-hot-sour-soup', 'Chicken Hot & Sour Soup', 52, 5.2, 3.8, 1.7, 0.4, 'hot and sour chicken soup'),
  soup('ic-chicken-sweet-corn-soup', 'Chicken Sweet Corn Soup', 62, 4.8, 6.6, 1.8, 0.5),
  soup('ic-chicken-clear-soup', 'Chicken Clear Soup', 34, 4.4, 1.8, 0.9, 0.3),
  soup('ic-seafood-tum-yum-soup', 'Seafood Tum Yum / Spicy Prawn Soup', 46, 5.8, 2.8, 1.2, 0.4, 'tom yum prawn soup, spicy prawn soup'),

  // Starters & Appetizers (15)
  starter('ic-chicken-lollipop', 'Chicken Lollipop (Drumsticks of Heaven)', 210, 248, 15.2, 14.5, 14.2, 0.6, [
    { label: '6 pieces (210 g)', gramWeight: 210, isDefault: true },
    { label: '1 piece (35 g)', gramWeight: 35 },
    { label: '100 g', gramWeight: 100 },
  ], 'chicken lollipop, drumsticks of heaven'),
  starter('ic-chicken-chilli-dry', 'Chicken Chilli Dry', 180, 196, 17.5, 10.2, 9.4, 0.9, undefined, 'chilli chicken dry, chili chicken'),
  starter('ic-chicken-manchurian-dry', 'Chicken Manchurian Dry', 180, 204, 15.8, 13.0, 9.8, 0.9),
  starter('ic-dragon-chicken', 'Dragon Chicken', 180, 226, 15.0, 15.5, 11.5, 1.0),
  starter('ic-chicken-65-chinese', 'Chicken 65 (Chinese Style)', 180, 232, 16.8, 11.2, 13.2, 0.8, undefined, 'chicken 65'),
  starter('ic-honey-chilli-chicken', 'Honey Chilli Chicken', 180, 238, 14.5, 20.5, 10.8, 0.7),
  starter('ic-chicken-spring-rolls', 'Chicken Spring Rolls', 120, 246, 9.6, 23.5, 12.5, 1.4, [
    { label: '2 pieces (120 g)', gramWeight: 120, isDefault: true },
    { label: '1 piece (60 g)', gramWeight: 60 },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('ic-prawns-chilli-dry', 'Prawns Chilli Dry', 170, 168, 16.5, 9.2, 7.2, 0.8, undefined, 'chilli prawns'),
  starter('ic-golden-fried-prawns', 'Golden Fried Prawns', 150, 235, 14.8, 17.5, 11.8, 0.7, [
    { label: '6 pieces (150 g)', gramWeight: 150, isDefault: true },
    { label: '1 piece (25 g)', gramWeight: 25 },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('ic-prawns-salt-pepper', 'Prawns Salt & Pepper', 160, 158, 17.2, 7.5, 6.5, 0.6),
  starter('ic-fish-chilli-dry', 'Fish Chilli Dry', 180, 192, 15.8, 10.8, 9.5, 0.8, undefined, 'chilli fish'),
  starter('ic-crispy-thread-chicken', 'Crispy Thread Chicken', 170, 258, 14.8, 19.0, 13.6, 0.9),
  starter('ic-chicken-momos', 'Chicken Momos (Steamed / Fried / Pan-Fried)', 180, 192, 10.8, 21.5, 6.8, 1.0, [
    { label: '6 pieces (180 g)', gramWeight: 180, isDefault: true },
    { label: '1 piece (30 g)', gramWeight: 30 },
    { label: '100 g', gramWeight: 100 },
  ], 'chicken momos, steamed chicken momo'),
  starter('ic-chicken-drumsticks-oyster', 'Chicken Drumsticks in Oyster Sauce', 180, 208, 16.4, 9.5, 11.4, 0.5, [
    { label: '2 pieces (180 g)', gramWeight: 180, isDefault: true },
    { label: '1 piece (90 g)', gramWeight: 90 },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('ic-kung-pao-chicken-dry', 'Kung Pao Chicken Dry', 180, 206, 16.8, 9.8, 11.0, 1.3),

  // Main Course Gravies (8)
  gravy('ic-chicken-chilli-gravy', 'Chicken Chilli Gravy', 148, 12.6, 8.8, 6.9, 0.8, 'chilli chicken gravy'),
  gravy('ic-chicken-manchurian-gravy', 'Chicken Manchurian Gravy', 146, 11.8, 10.5, 6.4, 0.8),
  gravy('ic-chicken-hot-garlic', 'Chicken in Hot Garlic Sauce', 138, 12.8, 8.2, 5.9, 0.8),
  gravy('ic-chicken-black-bean', 'Chicken in Black Bean Sauce', 134, 13.0, 7.8, 5.6, 1.0),
  gravy('ic-sweet-sour-chicken', 'Sweet & Sour Chicken', 156, 10.8, 14.5, 6.0, 0.9, 'sweet and sour chicken'),
  gravy('ic-kung-pao-chicken-gravy', 'Kung Pao Chicken Gravy', 162, 13.2, 8.6, 8.2, 1.1),
  gravy('ic-prawns-schezwan-sauce', 'Prawns in Schezwan Sauce', 132, 12.4, 7.2, 5.8, 0.8, 'schezwan prawns'),
  gravy('ic-fish-ginger-scallion', 'Sliced Fish in Ginger Scallion Sauce', 124, 13.5, 5.4, 5.2, 0.5, 'ginger scallion fish'),

  // Rice & Noodles (12)
  staple('ic-chicken-fried-rice', 'Chicken Fried Rice', 250, 184, 9.2, 23.4, 5.8, 1.2),
  staple('ic-egg-fried-rice', 'Egg Fried Rice', 250, 178, 6.4, 24.5, 6.0, 1.2),
  staple('ic-chicken-schezwan-fried-rice', 'Chicken Schezwan Fried Rice', 250, 192, 9.0, 23.8, 6.6, 1.3),
  staple('ic-chicken-triple-schezwan-rice', 'Chicken Triple Schezwan Fried Rice', 350, 198, 9.8, 23.5, 7.2, 1.4, 'chicken triple rice'),
  staple('ic-chicken-burnt-garlic-rice', 'Chicken Burnt Garlic Fried Rice', 250, 186, 9.2, 23.2, 6.1, 1.2),
  staple('ic-mixed-nonveg-fried-rice', 'Mixed Non-Veg Fried Rice', 260, 188, 10.6, 22.6, 6.0, 1.2, 'mixed fried rice'),
  staple('ic-chicken-hakka-noodles', 'Chicken Hakka Noodles', 250, 182, 8.8, 24.0, 5.6, 1.4, 'chicken chowmein'),
  staple('ic-chicken-schezwan-noodles', 'Chicken Schezwan Noodles', 250, 190, 8.9, 24.2, 6.4, 1.5),
  staple('ic-chicken-chilli-garlic-noodles', 'Chicken Chilli Garlic Noodles', 250, 186, 8.8, 23.8, 6.1, 1.4),
  staple('ic-prawn-hakka-noodles', 'Prawn Hakka Noodles', 250, 176, 9.4, 23.4, 4.9, 1.3, 'prawns hakka noodles'),
  staple('ic-chicken-american-chopsuey', 'Chicken American Chopsuey', 320, 188, 8.4, 24.0, 6.5, 1.4),
  staple('ic-mixed-nonveg-singapore-noodles', 'Mixed Non-Veg Singapore Noodles', 250, 180, 9.8, 23.2, 5.3, 1.3, 'mixed singapore noodles'),
]
