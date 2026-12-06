const materialIconNames = {
  food_drink: "fastfood",
  groceries: "local_grocery_store",
  restaurants: "restaurant",
  coffee: "coffee",
  alcohol: "local_bar",
  bakery: "bakery_dining",
  shopping: "shopping_bag",
  online_shopping: "web",
  clothing: "checkroom",
  jewelry: "diamond",
  electronics: "devices",
  personal_care: "content_cut",
  hair: "face_retouching_natural",
  cosmetics: "brush",
  housing: "home",
  mortgage: "domain",
  rent: "house",
  home_improvement: "construction",
  utilities: "lightbulb",
  internet: "router",
  phone: "smartphone",
  water: "water_drop",
  maintenance: "build",
  furniture: "chair",
  laundry: "local_laundry_service",
  transportation: "directions_car",
  gas: "local_gas_station",
  parking: "local_parking",
  auto_loan: "car_rental",
  auto_repair: "car_repair",
  taxi: "local_taxi",
  public_transit: "directions_bus",
  charging: "ev_station",
  bridge_toll: "toll",
  bicycle: "pedal_bike",
  travel: "flight",
  airfare: "airplane_ticket",
  hotel: "hotel",
  vacation: "beach_access",
  luggage: "luggage",
  entertainment: "movie",
  video_games: "videogame_asset",
  hobby: "palette",
  "3d_printing": "layers",
  music: "music_note",
  recreation: "sports_baseball",
  fitness: "fitness_center",
  events: "confirmation_number",
  computer: "computer",
  photography: "camera_alt",
  sports: "sports_soccer",
  books: "menu_book",
  news: "newspaper",
  gaming: "sports_esports",
  gambling: "casino",
  lottery: "local_activity",
  income: "attach_money",
  paycheck: "work_history",
  bonus: "star",
  savings: "savings",
  investments: "trending_up",
  stocks: "show_chart",
  buy: "shopping_cart",
  sale: "sell",
  dividend: "currency_exchange",
  crypto: "currency_bitcoin",
  bank: "account_balance",
  transfer: "swap_horiz",
  withdrawal: "money_off",
  fee: "price_change",
  tax: "description",
  loan: "money",
  refund: "settings_backup_restore",
  interest: "percent",
  reimbursement: "assignment_return",
  atm: "atm",
  pension: "account_balance_wallet",
  payment: "payment",
  credit_card: "credit_card",
  cc_payment: "credit_score",
  debt: "money_off_csred",
  cash: "payments",
  healthcare: "local_hospital",
  pharmacy: "medication",
  insurance: "shield",
  pets: "pets",
  vet: "healing",
  child_care: "child_care",
  education: "school",
  gift: "redeem",
  christmas: "ac_unit",
  holiday: "celebration",
  charity: "volunteer_activism",
  subscription: "subscriptions",
  legal: "gavel",
  accounting: "calculate",
  consulting: "handshake",
  shipping: "local_shipping",
  software: "code",
  streaming: "play_circle_fill",
  security: "security",
  storage: "inventory_2",
  tuition: "history_edu",
  baby_supplies: "child_friendly",
  toys: "toys",
  garden: "yard",
  home_insurance: "home_repair_service",
  party: "party_mode",
  flowers: "local_florist",
  donations: "favorite",
  service: "room_service",
  work: "work",
  print: "print",
  warning: "warning",
  help: "help_outline",
  unknown: "question_mark",
  category: "category",
} as const;

/** Resolves category icons to the same Material Icons glyphs used by Flutter. */
export class CategoryIcon {
  /** Normalizes raw icon names into snake_case keys matching `materialIconNames`. */
  private static normalize(icon?: string | null): string | null {
    if (!icon) return null;
    return icon
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_");
  }

  /** Returns a valid `materialIconNames` key, falling back to `"unknown"`. */
  static getKey(icon?: string | null): keyof typeof materialIconNames {
    const normalized = this.normalize(icon);
    return normalized && Object.hasOwn(materialIconNames, normalized) ? (normalized as keyof typeof materialIconNames) : "unknown";
  }

  /** Returns the underlying Material Icons glyph name for a category icon. */
  static getName(icon?: string | null): string {
    return materialIconNames[this.getKey(icon)];
  }

  /** Builds a 32x32 Iconify SVG URL for the resolved glyph in the given hex color. */
  static getUrl(icon?: string | null, hexColor = "#ffffff"): string {
    const key = this.getKey(icon);
    const isUnknown = key === "unknown";
    const name = this.getName(key).replace(/_/g, "-");
    const variantPrefix = isUnknown ? "round-" : "baseline-";
    const encodedColor = encodeURIComponent(hexColor);

    return `https://api.iconify.design/ic/${variantPrefix}${name}.svg?color=${encodedColor}&width=32&height=32`;
  }
}
