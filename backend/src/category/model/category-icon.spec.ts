import { setupTests } from "@backend/test/helpers.js";
setupTests();

import { CategoryIcon } from "@backend/category/model/category-icon.js";

describe("CategoryIcon", () => {
  it("resolves the same category keys used by the frontend to Material Icons URLs", () => {
    expect(CategoryIcon.getKey("food_drink")).toBe("food_drink");
    expect(CategoryIcon.getName("food_drink")).toBe("fastfood");
    expect(CategoryIcon.getUrl("food_drink")).toBe("https://api.iconify.design/ic/baseline-fastfood.svg?color=%23ffffff&width=32&height=32");
  });

  it("uses a safe question mark icon for missing or unknown category keys", () => {
    expect(CategoryIcon.getUrl()).toContain("https://api.iconify.design/ic/round-question-mark.svg?color=%23ffffff&width=32&height=32");
    expect(CategoryIcon.getUrl("not-a-category")).toContain("https://api.iconify.design/ic/round-question-mark.svg?color=%23ffffff&width=32&height=32");
  });
});
