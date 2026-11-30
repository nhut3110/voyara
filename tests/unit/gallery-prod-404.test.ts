import { describe, expect, it, vi } from "vitest";
import { guardDesignSystemGalleryRoute } from "@/app/dev/design-system/guard";

describe("Design System Gallery Production Gate (DS-02)", () => {
  it("invokes Next.js notFound() when NODE_ENV is production", () => {
    const mockNotFound = vi.fn(() => {
      throw new Error("NEXT_NOT_FOUND");
    });

    expect(() =>
      guardDesignSystemGalleryRoute("production", mockNotFound)
    ).toThrow("NEXT_NOT_FOUND");
    expect(mockNotFound).toHaveBeenCalledTimes(1);
  });

  it("allows rendering when NODE_ENV is development or test", () => {
    const mockNotFound = vi.fn(() => {
      throw new Error("NEXT_NOT_FOUND");
    });

    expect(() =>
      guardDesignSystemGalleryRoute("development", mockNotFound)
    ).not.toThrow();
    expect(mockNotFound).not.toHaveBeenCalled();
  });
});
