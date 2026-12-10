import type { Food } from '../../shared/types'

export type SeedPortion = {
  label: string
  gramWeight: number
  isDefault?: boolean
}

export type DailyHomeFoodEntry = Omit<Food, 'portions'> & {
  brand: string
  aliases: string
  portions: SeedPortion[]
}

const katoriPortions = (katoriGrams = 150, bowlGrams = 220): SeedPortion[] => [
  { label: `1 katori (${katoriGrams} g)`, gramWeight: katoriGrams, isDefault: true },
  { label: `1 bowl (${bowlGrams} g)`, gramWeight: bowlGrams },
  { label: '100 g', gramWeight: 100 },
]

const ricePortions = (bowlGrams = 200, plateGrams = 300): SeedPortion[] => [
  { label: `1 bowl (${bowlGrams} g)`, gramWeight: bowlGrams, isDefault: true },
  { label: `1 plate (${plateGrams} g)`, gramWeight: plateGrams },
  { label: '100 g', gramWeight: 100 },
]

const breadPortions = (unitName: string, pieceGrams: number): SeedPortion[] => [
  { label: `1 ${unitName} (${pieceGrams} g)`, gramWeight: pieceGrams, isDefault: true },
  { label: `2 ${unitName}s (${pieceGrams * 2} g)`, gramWeight: pieceGrams * 2 },
  { label: '100 g', gramWeight: 100 },
]

const sidePortions = (unitLabel: string, unitGrams: number, altLabel?: string, altGrams?: number): SeedPortion[] => {
  const list: SeedPortion[] = [{ label: `${unitLabel} (${unitGrams} g)`, gramWeight: unitGrams, isDefault: true }]
  if (altLabel && altGrams) {
    list.push({ label: `${altLabel} (${altGrams} g)`, gramWeight: altGrams })
  }
  list.push({ label: '100 g', gramWeight: 100 })
  return list
}

function entry(
  id: string,
  name: string,
  aliases: string,
  calories: number,
  protein: number,
  carbs: number,
  fat: number,
  fiber: number,
  portions: SeedPortion[],
): DailyHomeFoodEntry {
  const defaultPortion = portions.find((p) => p.isDefault) ?? portions[0]
  return {
    id,
    name,
    localName: 'Homestyle Indian',
    brand: 'Homestyle Indian',
    category: 'Homestyle Indian',
    source: 'seed',
    servingUnit: 'g',
    servingGrams: defaultPortion?.gramWeight ?? 100,
    calories,
    protein,
    carbs,
    fat,
    fiber,
    aliases,
    portions,
  }
}

export const DAILY_HOME_FOODS: DailyHomeFoodEntry[] = [
  // =========================================================================
  // 1. Daily Dry Sabzis (Sukhi Sabzi)
  // =========================================================================
  entry('home-aloo-jeera', 'Aloo Jeera', 'aloo jeera, jeera aloo, cumin potatoes, sukhi aloo sabzi', 142, 2.5, 22.0, 4.8, 2.6, katoriPortions(140, 220)),
  entry('home-bhindi-fry', 'Bhindi Fry', 'bhindi fry, kurkuri bhindi, okra fry, bhindi sukhi sabzi', 138, 2.6, 11.2, 8.8, 3.8, katoriPortions(120, 200)),
  entry('home-aloo-gobi', 'Aloo Gobi', 'aloo gobi, aloo gobhi, potato cauliflower sabzi, gobi aloo', 108, 2.4, 13.8, 4.6, 2.6, katoriPortions(150, 230)),
  entry('home-aloo-matar', 'Aloo Matar', 'aloo matar, aloo mutter, potato green peas sabzi', 114, 3.3, 15.6, 4.0, 3.1, katoriPortions(150, 230)),
  entry('home-patta-gobi-matar', 'Patta Gobi Matar', 'patta gobi matar, band gobi matar, cabbage peas sabzi, gobhi matar', 86, 2.6, 9.4, 4.0, 2.8, katoriPortions(140, 210)),
  entry('home-gajar-matar', 'Gajar Matar', 'gajar matar, carrot peas sabzi, gajar mutter', 92, 2.5, 11.4, 3.8, 3.2, katoriPortions(140, 210)),
  entry('home-shimla-mirch-aloo', 'Shimla Mirch Aloo', 'shimla mirch aloo, aloo capsicum sabzi, bell pepper potato', 106, 2.1, 14.5, 4.2, 2.4, katoriPortions(140, 210)),
  entry('home-baingan-aloo', 'Baingan Aloo', 'baingan aloo, aloo baingan, brinjal potato sabzi, eggplant potato', 102, 2.0, 13.2, 4.4, 2.9, katoriPortions(150, 220)),
  entry('home-karela-fry', 'Karela Fry', 'karela fry, karela sabzi, crispy bitter gourd, pavakkai fry', 148, 2.2, 10.6, 10.5, 3.4, katoriPortions(110, 180)),
  entry('home-lauki-sabzi', 'Lauki Sabzi', 'lauki sabzi, dudhi sabzi, ghiya sabzi, bottle gourd curry, sorakaya', 64, 1.2, 6.8, 3.4, 1.6, katoriPortions(160, 240)),
  entry('home-tori-sabzi', 'Tori Sabzi', 'tori sabzi, turai sabzi, gilki sabzi, ridge gourd curry, dodka', 68, 1.4, 7.2, 3.5, 1.8, katoriPortions(160, 240)),
  entry('home-tinda-masala', 'Tinda Masala', 'tinda masala, tinda sabzi, apple gourd curry', 74, 1.5, 7.6, 3.9, 1.9, katoriPortions(150, 230)),
  entry('home-parwal-aloo', 'Parwal Aloo', 'parwal aloo, aloo parwal, pointed gourd potato sabzi', 104, 2.1, 13.4, 4.5, 2.3, katoriPortions(150, 220)),
  entry('home-beans-aloo', 'Beans Aloo', 'beans aloo, aloo beans, french beans potato sabzi', 102, 2.4, 13.0, 4.3, 2.9, katoriPortions(140, 210)),
  entry('home-methi-aloo', 'Methi Aloo', 'methi aloo, aloo methi, fenugreek potato sabzi', 118, 3.0, 14.2, 5.2, 3.1, katoriPortions(140, 210)),
  entry('home-palak-aloo', 'Palak Aloo', 'palak aloo, aloo palak, spinach potato sabzi', 98, 2.8, 11.6, 4.3, 2.8, katoriPortions(150, 220)),
  entry('home-soya-chunks-sabzi', 'Soya Chunks Sabzi', 'soya chunks sabzi, nutrela sabzi, soya aloo sabzi, meal maker curry', 148, 14.8, 11.2, 4.6, 3.6, katoriPortions(160, 240)),

  // =========================================================================
  // 2. Daily Dals & Lentils
  // =========================================================================
  entry('home-toor-dal-tadka', 'Toor Dal Tadka', 'toor dal tadka, arhar dal tadka, toor dal, arhar dal, yellow dal tadka', 118, 6.4, 15.8, 3.2, 3.2, katoriPortions(160, 250)),
  entry('home-moong-dal', 'Moong Dal', 'moong dal, yellow moong dal, split moong dal, moong pappu', 104, 6.5, 14.6, 2.1, 2.8, katoriPortions(160, 250)),
  entry('home-masoor-dal', 'Masoor Dal', 'masoor dal, red lentil dal, pink lentil dal, masoor tadka', 108, 6.8, 15.2, 2.2, 3.1, katoriPortions(160, 250)),
  entry('home-chana-dal', 'Chana Dal', 'chana dal, lauki chana dal, bengal gram dal, chana dal fry', 128, 6.9, 17.4, 3.4, 3.8, katoriPortions(160, 250)),
  entry('home-dal-palak', 'Dal Palak', 'dal palak, daal palak, palak dal, spinach lentils', 96, 5.8, 12.2, 2.6, 3.0, katoriPortions(160, 250)),
  entry('home-whole-moong-dal', 'Whole Moong Dal', 'whole moong dal, sabut moong, green moong dal, hare moong ki dal', 112, 7.2, 15.8, 2.0, 4.1, katoriPortions(160, 250)),
  entry('home-sabut-masoor-dal', 'Sabut Masoor Dal', 'sabut masoor dal, kali masoor dal, whole brown lentils, akkha masoor', 116, 7.4, 16.0, 2.3, 3.9, katoriPortions(160, 250)),
  entry('home-gujarati-dal', 'Gujarati Dal', 'gujarati dal, sweet sour toor dal, khatti meethi dal', 102, 4.6, 14.8, 2.7, 2.4, katoriPortions(160, 250)),
  entry('home-maharashtrian-varan', 'Maharashtrian Varan', 'maharashtrian varan, varan bhat, sadha varan, plain toor dal', 98, 6.2, 14.2, 1.8, 2.6, katoriPortions(160, 240)),
  entry('home-sambar', 'Sambar', 'sambar, sambhar, south indian dal, vegetable sambar, drumstick sambar', 72, 3.4, 9.8, 2.1, 2.5, katoriPortions(180, 260)),

  // =========================================================================
  // 3. Everyday Gravy Curries (Rasedar Sabzi & Legumes)
  // =========================================================================
  entry('home-rajma-chawal', 'Rajma Chawal', 'rajma chawal, kidney bean curry with rice, rajma rice bowl', 144, 5.2, 23.4, 3.1, 3.4, ricePortions(260, 380)),
  entry('home-kala-chana-curry', 'Kala Chana Curry', 'kala chana curry, kala chana masala, black chickpeas curry, desi chana', 138, 7.4, 18.6, 3.6, 4.8, katoriPortions(160, 250)),
  entry('home-besan-kadhi', 'Besan Kadhi', 'besan kadhi, dahi kadhi, gujarati kadhi, plain kadhi', 86, 3.2, 8.4, 4.2, 0.9, katoriPortions(170, 260)),
  entry('home-aloo-tamatar-sabzi', 'Aloo Tamatar Ki Sabzi', 'aloo tamatar ki sabzi, aloo tamatar curry, rasedar aloo, bhandare wale aloo', 92, 1.9, 13.8, 3.2, 2.0, katoriPortions(160, 250)),
  entry('home-bharwa-bhindi', 'Bharwa Bhindi', 'bharwa bhindi, stuffed okra, bharli bhendi', 156, 4.2, 13.4, 9.6, 4.2, katoriPortions(130, 200)),
  entry('home-bharwa-baingan', 'Bharwa Baingan', 'bharwa baingan, stuffed brinjal, bharli vangi, gutti vankaya', 142, 3.8, 12.6, 8.6, 3.8, katoriPortions(150, 220)),
  entry('home-besan-gatta', 'Besan Gatta', 'besan gatta, gatte ki sabzi, rajasthani gatta curry', 154, 5.6, 15.2, 7.8, 2.6, katoriPortions(160, 240)),
  entry('home-pithla', 'Pithla', 'pithla, besan pithla, pithla bhakri, jhunka', 112, 4.8, 12.6, 4.6, 2.1, katoriPortions(150, 230)),
  entry('home-zunka', 'Zunka', 'zunka, jhunka, kanda zunka, dry besan sabzi', 158, 7.2, 17.8, 6.4, 3.2, katoriPortions(130, 200)),
  entry('home-aloo-posto', 'Aloo Posto', 'aloo posto, bengali potato poppy seed curry', 148, 3.1, 14.8, 8.5, 2.5, katoriPortions(150, 220)),
  entry('home-aloo-potol', 'Aloo Potol', 'aloo potol, potoler dalna, bengali parwal potato curry', 96, 1.9, 12.4, 4.2, 2.2, katoriPortions(150, 230)),
  entry('home-mix-veg-poriyal', 'Mix Veg Poriyal', 'mix veg poriyal, vegetable poriyal, south indian stir fry', 88, 2.4, 9.2, 4.5, 3.1, katoriPortions(130, 200)),
  entry('home-vegetable-thoran', 'Vegetable Thoran', 'thoran, vegetable thoran, cabbage thoran, kerala coconut stir fry', 94, 2.3, 8.8, 5.4, 3.2, katoriPortions(130, 200)),

  // =========================================================================
  // 4. Daily Breads (Roti / Paratha)
  // =========================================================================
  entry('home-phulka', 'Phulka', 'phulka, fulka, chapati, roti, tawa phulka, dry roti', 240, 7.8, 48.0, 1.8, 6.2, breadPortions('phulka', 30)),
  entry('home-plain-paratha', 'Plain Paratha', 'plain paratha, triangle paratha, tikona paratha, tawa paratha', 292, 7.2, 44.5, 9.4, 5.2, breadPortions('paratha', 65)),
  entry('home-gobi-paratha', 'Gobi Paratha', 'gobi paratha, gobhi paratha, cauliflower stuffed paratha', 236, 5.8, 34.0, 8.4, 4.1, breadPortions('paratha', 110)),
  entry('home-mooli-paratha', 'Mooli Paratha', 'mooli paratha, radish stuffed paratha', 224, 5.4, 32.5, 8.0, 3.8, breadPortions('paratha', 110)),
  entry('home-thepla', 'Thepla', 'thepla, methi thepla, gujarati thepla', 296, 7.8, 43.0, 10.2, 5.6, breadPortions('thepla', 40)),
  entry('home-methi-paratha', 'Methi Paratha', 'methi paratha, fenugreek paratha', 278, 7.4, 40.5, 9.6, 5.4, breadPortions('paratha', 65)),
  entry('home-jowar-bhakri', 'Jowar Bhakri', 'jowar bhakri, jowar roti, sorghum flatbread, jolada rotti', 235, 6.8, 46.5, 2.2, 6.4, breadPortions('bhakri', 80)),
  entry('home-bajra-bhakri', 'Bajra Bhakri', 'bajra bhakri, bajra roti, pearl millet flatbread, bajri bhakri', 246, 7.4, 44.8, 3.8, 6.8, breadPortions('bhakri', 80)),
  entry('home-rice-bhakri', 'Rice Bhakri', 'rice bhakri, tandlachi bhakri, akki rotti, rice flour flatbread', 218, 4.2, 47.0, 1.2, 1.6, breadPortions('bhakri', 75)),

  // =========================================================================
  // 5. Daily Rice Dishes & One-Pot Meals
  // =========================================================================
  entry('home-plain-steamed-rice', 'Plain Steamed Rice', 'plain steamed rice, chawal, bhat, boiled white rice, steamed rice', 130, 2.7, 28.2, 0.3, 0.4, ricePortions(200, 300)),
  entry('home-dal-khichdi', 'Dal Khichdi', 'dal khichdi, toor dal khichdi, homestyle khichdi, moong dal khichdi', 128, 4.8, 20.6, 2.8, 2.2, ricePortions(250, 350)),
  entry('home-masala-bhaat', 'Masala Bhaat', 'masala bhaat, maharashtrian masala rice, spiced vegetable rice', 156, 3.6, 25.4, 4.4, 2.4, ricePortions(220, 320)),
  entry('home-veg-tehri', 'Veg Tehri', 'veg tehri, tahiri, vegetable tehri, yellow spiced rice', 148, 3.4, 24.8, 3.8, 2.2, ricePortions(220, 320)),
  entry('home-curd-rice', 'Curd Rice', 'curd rice, thayir sadam, dahi bhat, yogurt rice', 124, 3.6, 19.8, 3.2, 0.6, ricePortions(220, 300)),
  entry('home-lemon-rice', 'Lemon Rice', 'lemon rice, chitranna, nimbu chawal, yellow lemon rice', 168, 3.4, 27.6, 4.8, 1.4, ricePortions(200, 300)),
  entry('home-tamarind-rice', 'Tamarind Rice', 'tamarind rice, puliyogare, puliyodharai, imli chawal', 176, 3.5, 28.8, 5.2, 1.8, ricePortions(200, 300)),

  // =========================================================================
  // 6. Daily Breakfast & Tiffin Staples
  // =========================================================================
  entry('home-kanda-poha', 'Kanda Poha', 'kanda poha, onion poha, indori poha, flattened rice', 138, 2.8, 23.6, 3.6, 1.6, ricePortions(180, 260)),
  entry('home-batata-poha', 'Batata Poha', 'batata poha, aloo poha, potato poha, flattened rice', 142, 2.6, 24.4, 3.8, 1.8, ricePortions(180, 260)),
  entry('home-rava-upma', 'Rava Upma', 'rava upma, suji upma, sooji upma, vegetable upma, semolina upma', 136, 3.6, 21.8, 3.8, 1.8, ricePortions(180, 250)),

  // =========================================================================
  // 7. Daily Non-Veg Homestyle Dishes
  // =========================================================================
  entry('home-homestyle-egg-curry', 'Homestyle Egg Curry', 'homestyle egg curry, anda kari, anda curry, boiled egg curry', 146, 8.8, 5.4, 9.8, 1.1, katoriPortions(180, 260)),
  entry('home-masala-omelette', 'Masala Omelette', 'masala omelette, anda omelette, indian omelette, onion chilli omelette', 168, 11.4, 2.4, 12.6, 0.5, sidePortions('1 omelette (2 eggs)', 120, '1 single egg omelette', 65)),
  entry('home-homestyle-chicken-curry', 'Homestyle Chicken Curry', 'homestyle chicken curry, ghar ka chicken, chicken curry, murgh curry', 154, 15.6, 4.2, 8.4, 0.9, katoriPortions(200, 300)),
  entry('home-fish-fry', 'Fish Fry', 'fish fry, tawa fish fry, masala fish fry, surmai fry, bangda fry', 196, 18.8, 4.8, 11.2, 0.4, sidePortions('1 piece', 100, '1 plate (2 pieces)', 200)),
  entry('home-fish-curry', 'Fish Curry', 'fish curry, homestyle fish curry, macher jhol, coastal fish curry', 128, 14.2, 3.8, 6.2, 0.8, katoriPortions(200, 300)),

  // =========================================================================
  // 8. Everyday Sides & Accompaniments
  // =========================================================================
  entry('home-kachumber-salad', 'Kachumber Salad', 'kachumber salad, koshimbir, cucumber tomato onion salad, indian salad', 34, 1.1, 6.4, 0.4, 1.8, katoriPortions(100, 150)),
  entry('home-roasted-papad', 'Roasted Papad', 'roasted papad, urad papad, moong papad, lijjat papad, dry roasted papad', 318, 21.0, 54.0, 2.2, 7.5, sidePortions('1 papad', 15, '2 papads', 30)),
  entry('home-mango-pickle', 'Mango Pickle (Achar)', 'achar, aam ka achar, mango pickle, avakaya, mango achar', 192, 1.6, 12.8, 14.8, 2.6, sidePortions('1 tbsp', 15, '1 tsp', 5)),
  entry('home-lemon-pickle', 'Lemon Pickle', 'lemon pickle, nimbu ka achar, lime pickle, achar', 132, 1.2, 18.4, 5.8, 2.2, sidePortions('1 tbsp', 15, '1 tsp', 5)),
  entry('home-green-chutney', 'Green Chutney', 'green chutney, coriander mint chutney, dhaniya pudina chutney, hari chutney', 58, 1.8, 7.6, 2.2, 2.6, sidePortions('1 tbsp', 20, '1 katori', 60)),
  entry('home-cucumber-raita', 'Cucumber Raita', 'cucumber raita, kheera raita, dahi raita, kakdi koshimbir', 56, 2.8, 4.4, 2.9, 0.6, katoriPortions(120, 180)),
]
