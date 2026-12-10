import type { Food } from '../../shared/types'

type SeedPortion = {
  label: string
  gramWeight: number
  isDefault?: boolean
}

export type IndianRestaurantFoodEntry = Omit<Food, 'portions'> & {
  brand: string
  aliases: string
  portions: SeedPortion[]
}

const makeAliases = (name: string, extra = '') => {
  const base = name.toLowerCase()
  const set = new Set<string>([base])
  if (base.includes('kabab')) set.add(base.replace(/kabab/g, 'kebab'))
  if (base.includes('chilli')) set.add(base.replace(/chilli/g, 'chili'))
  if (base.includes('matar')) set.add(base.replace(/matar/g, 'mutter'))
  if (base.includes('biryani')) set.add(base.replace(/biryani/g, 'biriyani'))
  if (extra) {
    for (const part of extra.split(',')) {
      const clean = part.trim().toLowerCase()
      if (clean) set.add(clean)
    }
  }
  return [...set].join(', ')
}

function starter(
  id: string,
  name: string,
  servingUnit: string,
  servingGrams: number,
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  portions: SeedPortion[],
  aliases = '',
): IndianRestaurantFoodEntry {
  return {
    id,
    name,
    localName: '',
    brand: '',
    aliases: makeAliases(name, aliases),
    category: 'Indian Starter',
    servingUnit,
    servingGrams,
    calories,
    protein,
    carbs,
    fat,
    fiber,
    source: 'seed',
    portions,
  }
}

function curry(
  id: string,
  name: string,
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  servingGrams = 200,
  aliases = '',
): IndianRestaurantFoodEntry {
  return {
    id,
    name,
    localName: '',
    brand: '',
    aliases: makeAliases(name, aliases),
    category: 'Indian Curry',
    servingUnit: 'katori',
    servingGrams,
    calories,
    protein,
    carbs,
    fat,
    fiber,
    source: 'seed',
    portions: [
      { label: `1 bowl (${servingGrams} g)`, gramWeight: servingGrams, isDefault: true },
      { label: '1 katori (150 g)', gramWeight: 150 },
      { label: '100 g', gramWeight: 100 },
    ],
  }
}

function bread(
  id: string,
  name: string,
  gramWeight: number,
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  aliases = '',
): IndianRestaurantFoodEntry {
  return {
    id,
    name,
    localName: '',
    brand: '',
    aliases: makeAliases(name, aliases),
    category: 'Indian Bread',
    servingUnit: 'piece',
    servingGrams: gramWeight,
    calories,
    protein,
    carbs,
    fat,
    fiber,
    source: 'seed',
    portions: [
      { label: `1 piece (${gramWeight} g)`, gramWeight, isDefault: true },
      { label: '100 g', gramWeight: 100 },
    ],
  }
}

function riceDish(
  id: string,
  name: string,
  plateGrams: number,
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  aliases = '',
): IndianRestaurantFoodEntry {
  return {
    id,
    name,
    localName: '',
    brand: '',
    aliases: makeAliases(name, aliases),
    category: 'Indian Rice & Biryani',
    servingUnit: 'serving',
    servingGrams: plateGrams,
    calories,
    protein,
    carbs,
    fat,
    fiber,
    source: 'seed',
    portions: [
      { label: `1 plate (${plateGrams} g)`, gramWeight: plateGrams, isDefault: true },
      { label: '1 bowl (200 g)', gramWeight: 200 },
      { label: '100 g', gramWeight: 100 },
    ],
  }
}

function dessertOrSide(
  id: string,
  name: string,
  servingUnit: string,
  servingGrams: number,
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  portions: SeedPortion[],
  category = 'Indian Dessert & Accompaniment',
  aliases = '',
): IndianRestaurantFoodEntry {
  return {
    id,
    name,
    localName: '',
    brand: '',
    aliases: makeAliases(name, aliases),
    category,
    servingUnit,
    servingGrams,
    calories,
    protein,
    carbs,
    fat,
    fiber,
    source: 'seed',
    portions,
  }
}

/**
 * 87 additional Indian restaurant dishes (pairing with the 5 already in
 * CURATED_INDIAN_FOODS to cover all 92 unique dishes across the 50 Veg + 50 Non-Veg menu).
 * Nutrients are normalized per 100 g / 100 ml with natural Indian serving portions.
 */
export const INDIAN_RESTAURANT_FOODS: IndianRestaurantFoodEntry[] = [
  // ---------- Starters & Chaats (9 new + Paneer Tikka already present) ----------
  starter('im-hara-bhara-kabab', 'Hara Bhara Kabab', 'piece', 50, 178, 5.4, 20.5, 8.2, 3.2, [
    { label: '2 pieces (100 g)', gramWeight: 100, isDefault: true },
    { label: '1 piece (50 g)', gramWeight: 50 },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('im-crispy-corn-chaat', 'Crispy Corn Chaat', 'serving', 150, 194, 4.2, 26.8, 7.8, 2.6, [
    { label: '1 plate (150 g)', gramWeight: 150, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('im-dahi-puri', 'Dahi Puri', 'piece', 30, 172, 4.4, 24.5, 6.2, 1.8, [
    { label: '6 pieces (180 g)', gramWeight: 180, isDefault: true },
    { label: '1 piece (30 g)', gramWeight: 30 },
    { label: '100 g', gramWeight: 100 },
  ], 'dahi batata puri'),
  starter('im-aloo-tikki-chaat', 'Aloo Tikki Chaat', 'piece', 90, 186, 3.8, 25.0, 7.8, 2.1, [
    { label: '2 pieces (180 g)', gramWeight: 180, isDefault: true },
    { label: '1 piece (90 g)', gramWeight: 90 },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('im-tandoori-gobi', 'Tandoori Gobi', 'serving', 180, 116, 4.2, 11.5, 5.8, 2.8, [
    { label: '1 serving (180 g)', gramWeight: 180, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('im-corn-cheese-cigar-rolls', 'Corn & Cheese Cigar Rolls', 'piece', 40, 268, 7.2, 24.0, 15.8, 1.6, [
    { label: '3 pieces (120 g)', gramWeight: 120, isDefault: true },
    { label: '1 piece (40 g)', gramWeight: 40 },
    { label: '100 g', gramWeight: 100 },
  ], 'corn cheese cigar rolls'),
  starter('im-palak-patta-chaat', 'Palak Patta Chaat', 'serving', 150, 196, 4.6, 22.0, 9.8, 2.4, [
    { label: '1 plate (150 g)', gramWeight: 150, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('im-paneer-malai-tikka', 'Paneer Malai Tikka', 'serving', 180, 258, 12.6, 6.2, 20.2, 0.6, [
    { label: '6 pieces (180 g)', gramWeight: 180, isDefault: true },
    { label: '1 piece (30 g)', gramWeight: 30 },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('im-pani-puri', 'Pani Puri', 'piece', 25, 128, 2.6, 20.5, 3.8, 1.9, [
    { label: '6 pieces (150 g)', gramWeight: 150, isDefault: true },
    { label: '1 piece (25 g)', gramWeight: 25 },
    { label: '100 g', gramWeight: 100 },
  ], 'golgappa, puchka'),

  // ---------- Vegetarian Main Course – Gravies & Sabzis (15 new) ----------
  curry('im-kadai-paneer', 'Kadai Paneer', 205, 9.6, 8.4, 14.8, 1.5, 200, 'karahi paneer'),
  curry('im-shahi-paneer', 'Shahi Paneer', 226, 8.8, 10.6, 16.5, 1.1),
  curry('im-paneer-lababdar', 'Paneer Lababdar', 218, 9.2, 9.8, 15.8, 1.3),
  curry('im-dal-tadka', 'Dal Tadka', 126, 5.8, 14.6, 4.8, 2.8, 200, 'yellow dal tadka, dal fry'),
  curry('im-chole-masala', 'Chole Masala', 148, 6.4, 18.8, 5.2, 4.4, 200, 'chana masala, chole'),
  curry('im-baingan-bharta', 'Baingan Bharta', 92, 2.2, 9.2, 5.2, 3.1, 180, 'baigan bharta'),
  curry('im-aloo-gobi-adraki', 'Aloo Gobi Adraki', 108, 2.6, 14.2, 4.6, 2.6, 180, 'aloo gobi'),
  curry('im-dum-aloo-kashmiri', 'Dum Aloo Kashmiri', 146, 2.8, 16.5, 7.6, 1.9, 200, 'kashmiri dum aloo'),
  curry('im-bhindi-do-pyaza', 'Bhindi Do Pyaza', 112, 2.8, 10.8, 6.4, 3.4, 160, 'bhindi sabzi'),
  curry('im-malai-kofta', 'Malai Kofta', 228, 5.8, 15.2, 16.0, 1.6, 220),
  curry('im-veg-kolhapuri', 'Veg Kolhapuri', 142, 3.4, 12.6, 8.6, 2.8, 200),
  curry('im-matar-paneer', 'Matar Paneer', 168, 8.4, 10.8, 10.2, 2.4, 200),
  curry('im-methi-malai-matar', 'Methi Malai Matar', 184, 5.2, 11.4, 13.0, 2.6, 200),
  curry('im-mix-veg-curry', 'Mix Veg Curry', 114, 3.2, 11.8, 6.0, 2.9, 200, 'mixed veg curry, mix veg'),
  curry('im-sarson-da-saag', 'Sarson Da Saag', 96, 3.8, 8.4, 5.2, 3.2, 200, 'sarson ka saag'),

  // ---------- Breads (7) ----------
  bread('im-butter-naan', 'Butter Naan', 75, 312, 7.8, 48.5, 9.6, 2.0, 'naan'),
  bread('im-garlic-naan', 'Garlic Naan', 80, 318, 7.9, 49.0, 9.8, 2.1, 'garlic butter naan'),
  bread('im-tandoori-roti', 'Tandoori Roti', 45, 264, 8.6, 52.0, 2.2, 5.2, 'roti tandoori'),
  bread('im-lachha-paratha', 'Lachha Paratha', 70, 332, 7.4, 45.2, 13.4, 3.8, 'laccha paratha'),
  bread('im-aloo-kulcha', 'Aloo Kulcha', 95, 284, 6.6, 45.8, 8.2, 2.6, 'amritsari kulcha'),
  bread('im-makki-di-roti', 'Makki Di Roti', 60, 258, 5.2, 48.5, 4.8, 4.2, 'makki ki roti'),
  bread('im-keema-naan', 'Keema Naan', 110, 296, 13.4, 34.5, 11.4, 1.8, 'kheema naan'),

  // ---------- Non-Veg Starters & Kebabs (12) ----------
  starter('im-chicken-tikka', 'Chicken Tikka', 'serving', 180, 168, 23.2, 3.8, 6.6, 0.4, [
    { label: '6 pieces (180 g)', gramWeight: 180, isDefault: true },
    { label: '1 piece (30 g)', gramWeight: 30 },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('im-tandoori-chicken', 'Tandoori Chicken', 'serving', 220, 174, 22.8, 3.4, 7.6, 0.3, [
    { label: '2 pieces (220 g)', gramWeight: 220, isDefault: true },
    { label: '1 piece (110 g)', gramWeight: 110 },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('im-chicken-malai-kabab', 'Chicken Malai Kabab', 'serving', 180, 214, 20.6, 3.6, 13.0, 0.2, [
    { label: '6 pieces (180 g)', gramWeight: 180, isDefault: true },
    { label: '1 piece (30 g)', gramWeight: 30 },
    { label: '100 g', gramWeight: 100 },
  ], 'chicken malai tikka'),
  starter('im-seekh-kabab', 'Seekh Kabab (Mutton / Chicken)', 'serving', 140, 226, 19.8, 4.2, 14.4, 0.5, [
    { label: '2 skewers (140 g)', gramWeight: 140, isDefault: true },
    { label: '1 skewer (70 g)', gramWeight: 70 },
    { label: '100 g', gramWeight: 100 },
  ], 'mutton seekh kabab, chicken seekh kabab'),
  starter('im-chicken-65', 'Chicken 65', 'serving', 160, 236, 17.6, 9.8, 14.0, 0.8, [
    { label: '1 serving (160 g)', gramWeight: 160, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('im-amritsari-fish-fry', 'Amritsari Fish Fry', 'serving', 160, 218, 17.2, 11.4, 11.6, 0.9, [
    { label: '1 serving (160 g)', gramWeight: 160, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('im-prawns-koliwada', 'Prawns Koliwada', 'serving', 150, 198, 18.4, 10.2, 9.2, 0.7, [
    { label: '1 serving (150 g)', gramWeight: 150, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('im-mutton-shammi-kabab', 'Mutton Shammi Kabab', 'piece', 50, 244, 16.8, 12.6, 14.2, 1.8, [
    { label: '3 pieces (150 g)', gramWeight: 150, isDefault: true },
    { label: '1 piece (50 g)', gramWeight: 50 },
    { label: '100 g', gramWeight: 100 },
  ], 'shami kabab'),
  starter('im-reshmi-kabab', 'Reshmi Kabab', 'serving', 180, 206, 21.0, 3.8, 11.8, 0.3, [
    { label: '6 pieces (180 g)', gramWeight: 180, isDefault: true },
    { label: '1 piece (30 g)', gramWeight: 30 },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('im-chicken-pakora', 'Chicken Pakora', 'serving', 150, 248, 16.2, 13.8, 14.2, 1.1, [
    { label: '1 serving (150 g)', gramWeight: 150, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ]),
  starter('im-egg-bhurji', 'Egg Bhurji', 'serving', 150, 168, 11.6, 4.8, 11.4, 0.8, [
    { label: '1 plate (150 g)', gramWeight: 150, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ], 'anda bhurji, Indian scrambled eggs'),
  starter('im-fish-tikka', 'Fish Tikka', 'serving', 180, 154, 21.8, 3.6, 5.8, 0.4, [
    { label: '6 pieces (180 g)', gramWeight: 180, isDefault: true },
    { label: '1 piece (30 g)', gramWeight: 30 },
    { label: '100 g', gramWeight: 100 },
  ]),

  // ---------- Non-Veg Main Course – Gravies (20) ----------
  curry('im-butter-chicken', 'Butter Chicken (Murgh Makhani)', 216, 14.6, 8.2, 14.0, 0.9, 220, 'butter chicken, murgh makhani'),
  curry('im-chicken-tikka-masala', 'Chicken Tikka Masala', 188, 15.2, 7.8, 10.8, 1.1, 220),
  curry('im-kadai-chicken', 'Kadai Chicken', 174, 15.8, 6.8, 9.4, 1.2, 220, 'karahi chicken'),
  curry('im-chicken-korma', 'Chicken Korma', 212, 13.8, 7.4, 14.2, 0.9, 220),
  curry('im-rogan-josh', 'Rogan Josh', 204, 14.4, 5.8, 13.8, 0.8, 220, 'mutton rogan josh'),
  curry('im-mutton-bhuna', 'Mutton Bhuna', 226, 15.8, 6.4, 15.4, 1.0, 200, 'bhuna gosht'),
  curry('im-mutton-handi', 'Mutton Handi', 214, 14.6, 6.2, 14.6, 0.9, 220, 'handi mutton'),
  curry('im-keema-matar', 'Keema Matar', 196, 14.8, 7.6, 11.8, 1.8, 200, 'kheema matar'),
  curry('im-egg-curry', 'Egg Curry (Anda Masala)', 148, 8.8, 7.4, 9.4, 1.1, 220, 'egg curry, anda masala, anda curry'),
  curry('im-goan-fish-curry', 'Goan Fish Curry', 138, 12.8, 5.2, 7.4, 0.9, 220),
  curry('im-malabar-prawn-curry', 'Malabar Prawn Curry', 142, 13.2, 5.4, 7.6, 0.8, 220),
  curry('im-prawn-masala', 'Prawn Masala', 146, 14.6, 6.8, 6.6, 1.1, 200, 'prawns masala'),
  curry('im-chicken-chettinad', 'Chicken Chettinad', 184, 15.4, 6.4, 10.8, 1.2, 220),
  curry('im-handi-chicken', 'Handi Chicken', 178, 15.2, 6.6, 10.0, 1.0, 220),
  curry('im-mutton-vindaloo', 'Mutton Vindaloo', 194, 15.0, 7.2, 11.6, 1.0, 220),
  curry('im-chicken-saagwala', 'Chicken Saagwala', 156, 15.6, 5.4, 8.0, 1.8, 220, 'palak chicken'),
  curry('im-laal-maas', 'Laal Maas', 218, 15.2, 5.8, 14.8, 1.0, 200, 'lal maas'),
  curry('im-fish-curry-masala', 'Fish Curry Masala', 136, 13.8, 5.6, 6.4, 0.9, 220, 'fish curry'),
  curry('im-chicken-cafreal', 'Chicken Cafreal / Peri-Peri Masala', 172, 16.4, 5.8, 9.2, 1.1, 200, 'chicken cafreal'),
  curry('im-mutton-korma', 'Mutton Korma', 234, 14.0, 7.2, 16.6, 0.9, 220),

  // ---------- Rice & Biryani (11 new + Jeera Rice already present) ----------
  riceDish('im-veg-dum-biryani', 'Veg Dum Biryani', 280, 156, 3.8, 24.8, 4.6, 1.9, 'veg biryani'),
  riceDish('im-paneer-tikka-biryani', 'Paneer Tikka Biryani', 300, 188, 7.6, 22.4, 7.4, 1.6, 'paneer biryani'),
  riceDish('im-veg-pulao', 'Veg Pulao', 240, 148, 3.4, 24.5, 4.0, 1.7, 'vegetable pulao'),
  riceDish('im-steamed-basmati-rice', 'Steamed Basmati Rice', 220, 130, 2.7, 28.2, 0.4, 0.4, 'plain basmati rice, white basmati rice'),
  riceDish('im-kashmiri-pulao', 'Kashmiri Pulao', 240, 178, 3.8, 26.8, 6.2, 1.6),
  riceDish('im-chicken-dum-biryani', 'Chicken Dum Biryani', 320, 184, 10.6, 21.4, 6.2, 1.2, 'chicken biryani'),
  riceDish('im-mutton-dum-biryani', 'Mutton Dum Biryani', 320, 208, 11.2, 20.4, 9.0, 1.1, 'mutton biryani'),
  riceDish('im-hyderabadi-biryani', 'Hyderabadi Biryani (Chicken / Mutton)', 320, 196, 11.0, 21.0, 7.6, 1.2, 'hyderabadi chicken biryani, hyderabadi mutton biryani'),
  riceDish('im-egg-biryani', 'Egg Biryani', 280, 166, 6.8, 22.5, 5.4, 1.2, 'anda biryani'),
  riceDish('im-prawn-biryani', 'Prawn Biryani', 300, 172, 10.8, 21.6, 4.8, 1.1, 'prawns biryani'),
  riceDish('im-keema-pulao', 'Keema Pulao', 280, 192, 10.2, 21.8, 7.0, 1.2, 'kheema pulao'),

  // ---------- Desserts & Accompaniments (13) ----------
  dessertOrSide('im-gulab-jamun', 'Gulab Jamun', 'piece', 40, 325, 4.2, 48.0, 13.0, 0.4, [
    { label: '2 pieces (80 g)', gramWeight: 80, isDefault: true },
    { label: '1 piece (40 g)', gramWeight: 40 },
    { label: '100 g', gramWeight: 100 },
  ]),
  dessertOrSide('im-rasmalai', 'Rasmalai', 'piece', 60, 218, 6.8, 26.5, 9.4, 0.2, [
    { label: '2 pieces (120 g)', gramWeight: 120, isDefault: true },
    { label: '1 piece (60 g)', gramWeight: 60 },
    { label: '100 g', gramWeight: 100 },
  ], 'Indian Dessert & Accompaniment', 'ras malai'),
  dessertOrSide('im-gajar-ka-halwa', 'Gajar Ka Halwa', 'serving', 120, 256, 4.4, 32.5, 12.2, 1.6, [
    { label: '1 bowl (120 g)', gramWeight: 120, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ], 'Indian Dessert & Accompaniment', 'gajar halwa, carrot halwa'),
  dessertOrSide('im-kheer-payasam', 'Kheer / Payasam', 'serving', 150, 164, 4.2, 24.8, 5.4, 0.3, [
    { label: '1 bowl (150 g)', gramWeight: 150, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ], 'Indian Dessert & Accompaniment', 'rice kheer, payasam, vermicelli kheer'),
  dessertOrSide('im-jalebi', 'Jalebi', 'piece', 30, 342, 3.0, 58.0, 11.2, 0.5, [
    { label: '2 pieces (60 g)', gramWeight: 60, isDefault: true },
    { label: '1 piece (30 g)', gramWeight: 30 },
    { label: '100 g', gramWeight: 100 },
  ]),
  dessertOrSide('im-kulfi', 'Kulfi (Malai / Mango / Pista)', 'piece', 70, 228, 5.4, 25.0, 11.8, 0.3, [
    { label: '1 stick (70 g)', gramWeight: 70, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ], 'Indian Dessert & Accompaniment', 'malai kulfi, mango kulfi, pista kulfi'),
  dessertOrSide('im-boondi-raita', 'Boondi Raita', 'katori', 150, 98, 3.6, 9.2, 5.2, 0.5, [
    { label: '1 bowl (150 g)', gramWeight: 150, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ]),
  dessertOrSide('im-mixed-veg-raita', 'Mixed Veg Raita', 'katori', 150, 64, 3.4, 6.2, 2.8, 0.8, [
    { label: '1 bowl (150 g)', gramWeight: 150, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ], 'Indian Dessert & Accompaniment', 'veg raita, cucumber raita'),
  dessertOrSide('im-masala-papad', 'Masala Papad', 'piece', 30, 238, 12.2, 32.4, 6.8, 4.6, [
    { label: '1 piece (30 g)', gramWeight: 30, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ]),
  dessertOrSide('im-mango-lassi', 'Mango Lassi', 'ml', 250, 94, 2.8, 15.6, 2.2, 0.4, [
    { label: '1 glass (250 ml)', gramWeight: 250, isDefault: true },
    { label: '100 ml', gramWeight: 100 },
    { label: '100 g', gramWeight: 100 },
  ], 'Beverages'),
  dessertOrSide('im-shahi-tukda', 'Shahi Tukda', 'piece', 110, 312, 5.6, 39.5, 14.6, 0.7, [
    { label: '1 piece (110 g)', gramWeight: 110, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ]),
  dessertOrSide('im-onion-chilli-salad', 'Onion & Green Chilli Salad', 'serving', 80, 38, 1.2, 8.4, 0.2, 1.8, [
    { label: '1 plate (80 g)', gramWeight: 80, isDefault: true },
    { label: '100 g', gramWeight: 100 },
  ], 'Indian Accompaniment', 'masala onion salad, sirka pyaz'),
  dessertOrSide('im-mint-coriander-chutney', 'Mint & Coriander Chutney', 'serving', 50, 48, 2.2, 7.6, 0.9, 2.8, [
    { label: '1 bowl (50 g)', gramWeight: 50, isDefault: true },
    { label: '1 tbsp (20 g)', gramWeight: 20 },
    { label: '100 g', gramWeight: 100 },
  ], 'Indian Accompaniment', 'hari chutney, pudina chutney, green chutney'),
]
