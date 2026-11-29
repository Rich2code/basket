/** Shops + catalog. Huge open UK retail catalog merged with curated staples. */
window.BASKET_DATA = (() => {
  const live = window.BASKET_LIVE_DATA || {};
  const priceOverrides = live.priceOverrides || {};
  const huge = Array.isArray(window.BASKET_CATALOG) ? window.BASKET_CATALOG : [];

  const shops = [
    { id: "aldi", name: "Aldi", color: "#00205B", club: false },
    { id: "lidl", name: "Lidl", color: "#0050AA", club: false },
    { id: "asda", name: "Asda", color: "#00A0E2", club: true, clubName: "Asda Rewards" },
    { id: "tesco", name: "Tesco", color: "#00539F", club: true, clubName: "Clubcard" },
    { id: "sainsburys", name: "Sainsbury’s", color: "#EC891D", club: true, clubName: "Nectar" },
    { id: "morrisons", name: "Morrisons", color: "#00563F", club: true, clubName: "More Card" },
    { id: "waitrose", name: "Waitrose", color: "#6B8E23", club: true, clubName: "myWaitrose" },
  ];

  // Base km from a fictional home; location can shuffle these a bit.
  const defaultDistances = {
    aldi: 1.2,
    lidl: 1.8,
    asda: 2.4,
    tesco: 0.9,
    sainsburys: 1.5,
    morrisons: 2.1,
    waitrose: 2.8,
  };

  // Curated UK staples first — strong aliases + Lidl/Waitrose coverage.
  const staples = [
    { key: "milk", aliases: ["semi skimmed", "whole milk", "2 pints"], label: "Milk (2 pints)", unit: "2pt", prices: { aldi: 1.29, lidl: 1.29, asda: 1.45, tesco: 1.55, sainsburys: 1.50, morrisons: 1.49, waitrose: 1.70 } },
    { key: "eggs", aliases: ["free range eggs", "box of eggs"], label: "Eggs (6)", unit: "6pk", prices: { aldi: 1.69, lidl: 1.65, asda: 1.89, tesco: 1.95, sainsburys: 1.90, morrisons: 1.85, waitrose: 2.40 } },
    { key: "bread", aliases: ["loaf", "white bread", "brown bread"], label: "Bread (loaf)", unit: "loaf", prices: { aldi: 0.95, lidl: 0.89, asda: 1.10, tesco: 1.20, sainsburys: 1.15, morrisons: 1.10, waitrose: 1.50 } },
    { key: "butter", aliases: ["blok butter", "spreadable"], label: "Butter (250g)", unit: "250g", prices: { aldi: 1.99, lidl: 1.95, asda: 2.25, tesco: 2.40, sainsburys: 2.35, morrisons: 2.30, waitrose: 2.80 } },
    { key: "cheese", aliases: ["cheddar", "block cheese"], label: "Cheddar (350g)", unit: "350g", prices: { aldi: 2.49, lidl: 2.39, asda: 2.75, tesco: 2.90, sainsburys: 2.85, morrisons: 2.80, waitrose: 3.40 } },
    { key: "yogurt", aliases: ["yoghurt", "greek yogurt"], label: "Yogurt (4pk)", unit: "4pk", prices: { aldi: 1.59, lidl: 1.55, asda: 1.80, tesco: 1.85, sainsburys: 1.80, morrisons: 1.75, waitrose: 2.20 } },
    { key: "bananas", aliases: ["banana"], label: "Bananas (5)", unit: "5", prices: { aldi: 0.89, lidl: 0.85, asda: 0.95, tesco: 0.99, sainsburys: 0.95, morrisons: 0.92, waitrose: 1.20 } },
    { key: "apples", aliases: ["apple", "braeburn", "gala"], label: "Apples (6)", unit: "6", prices: { aldi: 1.49, lidl: 1.45, asda: 1.70, tesco: 1.80, sainsburys: 1.75, morrisons: 1.70, waitrose: 2.10 } },
    { key: "potatoes", aliases: ["potato", "spuds", "new potatoes"], label: "Potatoes (2.5kg)", unit: "2.5kg", prices: { aldi: 1.69, lidl: 1.59, asda: 1.90, tesco: 2.00, sainsburys: 1.95, morrisons: 1.89, waitrose: 2.50 } },
    { key: "onions", aliases: ["onion"], label: "Onions (1kg)", unit: "1kg", prices: { aldi: 0.79, lidl: 0.75, asda: 0.95, tesco: 0.99, sainsburys: 0.95, morrisons: 0.90, waitrose: 1.20 } },
    { key: "tomatoes", aliases: ["tomato", "vine tomatoes"], label: "Tomatoes (pack)", unit: "pack", prices: { aldi: 1.29, lidl: 1.25, asda: 1.50, tesco: 1.55, sainsburys: 1.50, morrisons: 1.45, waitrose: 1.90 } },
    { key: "chicken", aliases: ["chicken breast", "chicken breasts"], label: "Chicken breast (500g)", unit: "500g", prices: { aldi: 3.79, lidl: 3.69, asda: 4.20, tesco: 4.50, sainsburys: 4.40, morrisons: 4.30, waitrose: 5.50 } },
    { key: "mince", aliases: ["beef mince", "minced beef"], label: "Beef mince (500g)", unit: "500g", prices: { aldi: 2.99, lidl: 2.89, asda: 3.40, tesco: 3.60, sainsburys: 3.50, morrisons: 3.45, waitrose: 4.40 } },
    { key: "salmon", aliases: ["salmon fillet", "fish"], label: "Salmon fillets (2)", unit: "2", prices: { aldi: 4.49, lidl: 4.39, asda: 5.00, tesco: 5.50, sainsburys: 5.25, morrisons: 5.10, waitrose: 6.50 } },
    { key: "pasta", aliases: ["spaghetti", "penne"], label: "Pasta (500g)", unit: "500g", prices: { aldi: 0.69, lidl: 0.65, asda: 0.85, tesco: 0.95, sainsburys: 0.90, morrisons: 0.85, waitrose: 1.20 } },
    { key: "rice", aliases: ["basmati", "long grain"], label: "Rice (1kg)", unit: "1kg", prices: { aldi: 1.29, lidl: 1.25, asda: 1.50, tesco: 1.60, sainsburys: 1.55, morrisons: 1.50, waitrose: 2.00 } },
    { key: "cereal", aliases: ["cornflakes", "weeting", "weetabix", "porridge"], label: "Cereal", unit: "box", prices: { aldi: 1.49, lidl: 1.45, asda: 2.00, tesco: 2.20, sainsburys: 2.10, morrisons: 2.00, waitrose: 2.80 } },
    { key: "coffee", aliases: ["instant coffee", "ground coffee"], label: "Coffee (100g)", unit: "100g", prices: { aldi: 2.49, lidl: 2.39, asda: 3.00, tesco: 3.25, sainsburys: 3.10, morrisons: 3.00, waitrose: 3.90 } },
    { key: "tea", aliases: ["tea bags", "pg tips"], label: "Tea bags (80)", unit: "80", prices: { aldi: 1.79, lidl: 1.75, asda: 2.20, tesco: 2.40, sainsburys: 2.30, morrisons: 2.20, waitrose: 2.90 } },
    { key: "orange juice", aliases: ["oj", "juice"], label: "Orange juice (1L)", unit: "1L", prices: { aldi: 1.29, lidl: 1.25, asda: 1.50, tesco: 1.60, sainsburys: 1.55, morrisons: 1.50, waitrose: 1.95 } },
    { key: "toilet roll", aliases: ["toilet paper", "loo roll"], label: "Toilet roll (9)", unit: "9pk", prices: { aldi: 3.49, lidl: 3.39, asda: 4.00, tesco: 4.25, sainsburys: 4.10, morrisons: 3.95, waitrose: 5.00 } },
    { key: "washing up liquid", aliases: ["fairy", "dish soap"], label: "Washing-up liquid", unit: "bottle", prices: { aldi: 0.85, lidl: 0.79, asda: 1.20, tesco: 1.35, sainsburys: 1.30, morrisons: 1.25, waitrose: 1.60 } },
    { key: "bin bags", aliases: ["rubbish bags", "trash bags"], label: "Bin bags", unit: "roll", prices: { aldi: 1.49, lidl: 1.45, asda: 1.80, tesco: 1.90, sainsburys: 1.85, morrisons: 1.75, waitrose: 2.30 } },
    { key: "crisps", aliases: ["walkers", "chips"], label: "Crisps (6pk)", unit: "6pk", prices: { aldi: 1.69, lidl: 1.65, asda: 2.00, tesco: 2.20, sainsburys: 2.10, morrisons: 2.00, waitrose: 2.50 } },
    { key: "chocolate", aliases: ["dairy milk", "galaxy"], label: "Chocolate bar", unit: "bar", prices: { aldi: 0.89, lidl: 0.85, asda: 1.10, tesco: 1.25, sainsburys: 1.20, morrisons: 1.15, waitrose: 1.40 } },
    { key: "baked beans", aliases: ["beans", "heinz beans"], label: "Baked beans", unit: "tin", prices: { aldi: 0.55, lidl: 0.49, asda: 0.75, tesco: 0.85, sainsburys: 0.80, morrisons: 0.75, waitrose: 1.00 } },
    { key: "tinned tomatoes", aliases: ["chopped tomatoes", "canned tomatoes"], label: "Tinned tomatoes", unit: "tin", prices: { aldi: 0.45, lidl: 0.42, asda: 0.55, tesco: 0.60, sainsburys: 0.58, morrisons: 0.55, waitrose: 0.75 } },
    { key: "olive oil", aliases: ["oil"], label: "Olive oil (500ml)", unit: "500ml", prices: { aldi: 2.99, lidl: 2.89, asda: 3.50, tesco: 3.75, sainsburys: 3.60, morrisons: 3.40, waitrose: 4.50 } },
    { key: "sugar", aliases: ["granulated sugar"], label: "Sugar (1kg)", unit: "1kg", prices: { aldi: 0.99, lidl: 0.95, asda: 1.15, tesco: 1.20, sainsburys: 1.15, morrisons: 1.10, waitrose: 1.40 } },
    { key: "flour", aliases: ["plain flour", "self raising"], label: "Flour (1.5kg)", unit: "1.5kg", prices: { aldi: 0.75, lidl: 0.69, asda: 0.90, tesco: 0.95, sainsburys: 0.92, morrisons: 0.89, waitrose: 1.15 } },
    { key: "kitchen towel", aliases: ["paper towel", "kitchen roll"], label: "Kitchen towel", unit: "2pk", prices: { aldi: 1.79, lidl: 1.69, asda: 2.20, tesco: 2.40, sainsburys: 2.30, morrisons: 2.20, waitrose: 2.90 } },
    { key: "lettuce", aliases: ["salad", "rocket"], label: "Salad bag", unit: "bag", prices: { aldi: 0.99, lidl: 0.95, asda: 1.20, tesco: 1.30, sainsburys: 1.25, morrisons: 1.20, waitrose: 1.60 } },
    { key: "cucumber", aliases: [], label: "Cucumber", unit: "each", prices: { aldi: 0.65, lidl: 0.59, asda: 0.75, tesco: 0.79, sainsburys: 0.75, morrisons: 0.72, waitrose: 0.95 } },
    { key: "carrots", aliases: ["carrot"], label: "Carrots (1kg)", unit: "1kg", prices: { aldi: 0.55, lidl: 0.49, asda: 0.65, tesco: 0.69, sainsburys: 0.65, morrisons: 0.62, waitrose: 0.85 } },
    { key: "bacon", aliases: ["streaky bacon", "back bacon"], label: "Bacon (300g)", unit: "300g", prices: { aldi: 2.29, lidl: 2.19, asda: 2.60, tesco: 2.80, sainsburys: 2.70, morrisons: 2.60, waitrose: 3.40 } },
    { key: "sausages", aliases: ["sausage", "bangers"], label: "Sausages (8)", unit: "8", prices: { aldi: 1.99, lidl: 1.89, asda: 2.40, tesco: 2.60, sainsburys: 2.50, morrisons: 2.40, waitrose: 3.20 } },
    { key: "ice cream", aliases: ["ben and jerrys", "magnum"], label: "Ice cream", unit: "tub", prices: { aldi: 1.99, lidl: 1.89, asda: 2.50, tesco: 3.00, sainsburys: 2.80, morrisons: 2.70, waitrose: 3.50 } },
    { key: "washing powder", aliases: ["laundry", "detergent", "pods"], label: "Laundry detergent", unit: "box", prices: { aldi: 3.99, lidl: 3.79, asda: 5.00, tesco: 5.50, sainsburys: 5.25, morrisons: 4.95, waitrose: 6.50 } },
    { key: "shampoo", aliases: [], label: "Shampoo", unit: "bottle", prices: { aldi: 1.49, lidl: 1.39, asda: 2.50, tesco: 2.80, sainsburys: 2.60, morrisons: 2.40, waitrose: 3.50 } },
    { key: "toothpaste", aliases: [], label: "Toothpaste", unit: "tube", prices: { aldi: 0.95, lidl: 0.89, asda: 1.50, tesco: 1.75, sainsburys: 1.60, morrisons: 1.50, waitrose: 2.20 } },
  ];

  const clubMult = {
    tesco: 0.85,
    sainsburys: 0.88,
    asda: 0.90,
    morrisons: 0.9,
    waitrose: 0.92,
  };

  const seen = new Set(staples.map((s) => s.key));
  const mergedHuge = [];
  for (const item of huge) {
    if (!item || !item.key || seen.has(item.key)) continue;
    seen.add(item.key);
    mergedHuge.push({
      key: item.key,
      label: item.label,
      aliases: Array.isArray(item.aliases) ? item.aliases : [],
      unit: item.unit || "each",
      category: item.category || null,
      prices: item.prices || {},
    });
  }

  const catalog = [...staples, ...mergedHuge].map((item) => ({
    ...item,
    prices: {
      ...item.prices,
      ...(priceOverrides[item.key] || {}),
    },
  }));

  return {
    shops,
    defaultDistances,
    catalog,
    clubMult,
    catalogMeta: {
      stapleCount: staples.length,
      hugeCount: mergedHuge.length,
      total: catalog.length,
      source: "UK supermarket open price dataset + curated staples",
    },
  };
})();
