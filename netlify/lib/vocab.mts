// Fixed vocabularies shared by the web app and Edge Functions.

export const TAG_DIMENSIONS = {
  meal: ['breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'side'],
  diet: ['gluten-free', 'dairy-free', 'low FODMAP', 'vegetarian', 'vegan', 'high protein', 'low carb'],
  cuisine: ['Mediterranean', 'Israeli / Middle Eastern', 'Mexican', 'Italian', 'Asian', 'American', 'Indian', 'Greek'],
  protein: ['chicken', 'beef', 'pork', 'turkey', 'fish', 'shrimp', 'eggs', 'beans / legumes', 'tofu', 'no meat'],
  method: ['sheet pan', 'one pot', 'Instant Pot', 'slow cooker', 'grill', 'oven', 'stovetop', 'no-cook'],
  time: ['under 30 min', '30–60 min', 'weekend project'],
  occasion: ['weeknight', 'Shabbat', 'company', 'meal prep', 'lunchbox', 'kid-friendly'],
} as const;

export type TagDimension = keyof typeof TAG_DIMENSIONS;
export const ALL_TAGS: string[] = Object.values(TAG_DIMENSIONS).flat();
export const DIMENSION_LABEL: Record<TagDimension, string> = {
  meal: 'Meal', diet: 'Diet', cuisine: 'Cuisine', protein: 'Protein', method: 'Method', time: 'Time', occasion: 'Occasion',
};

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'side'] as const;
export type Meal = typeof MEALS[number];

export const SECTIONS = ['produce', 'meat_seafood', 'dairy_eggs', 'bakery', 'pantry', 'canned_jarred', 'spices', 'frozen', 'snacks', 'beverages', 'other'] as const;
export type Section = typeof SECTIONS[number];
export const SECTION_LABEL: Record<Section, string> = {
  produce: 'Produce', meat_seafood: 'Meat & Seafood', dairy_eggs: 'Dairy & Eggs', bakery: 'Bakery',
  pantry: 'Pantry & Dry Goods', canned_jarred: 'Canned & Jarred', spices: 'Spices', frozen: 'Frozen',
  snacks: 'Snacks', beverages: 'Beverages', other: 'Other',
};

export const STORES = ['king_soopers', 'costco', 'sprouts', 'any'] as const;
export type Store = typeof STORES[number];
export const STORE_LABEL: Record<Store, string> = {
  king_soopers: 'King Soopers', costco: 'Costco', sprouts: 'Sprouts', any: 'Anywhere',
};
