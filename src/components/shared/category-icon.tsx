import * as React from "react";
import {
  Baby,
  Banknote,
  BedDouble,
  Beer,
  Bike,
  BusFront,
  CableCar,
  Camera,
  CarFront,
  CarTaxiFront,
  CircleEllipsis,
  Coffee,
  CupSoda,
  Drama,
  Droplets,
  FerrisWheel,
  Fuel,
  Gift,
  HandCoins,
  HeartPulse,
  Hotel,
  House,
  Landmark,
  Luggage,
  Map as MapIcon,
  Mountain,
  Pill,
  Plane,
  Sailboat,
  Sandwich,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Sparkles,
  Stamp,
  Ticket,
  TrainFront,
  TramFront,
  Utensils,
  WashingMachine,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import { getCategoryBySlug } from "@/lib/catalogs";
import { cn } from "@/lib/utils";

const ICON_BY_NAME: Record<string, LucideIcon> = {
  utensils: Utensils,
  sandwich: Sandwich,
  coffee: Coffee,
  "cup-soda": CupSoda,
  beer: Beer,
  "shopping-basket": ShoppingBasket,
  hotel: Hotel,
  "bed-double": BedDouble,
  house: House,
  plane: Plane,
  "train-front": TrainFront,
  "tram-front": TramFront,
  "bus-front": BusFront,
  "car-taxi-front": CarTaxiFront,
  "car-front": CarFront,
  bike: Bike,
  fuel: Fuel,
  sailboat: Sailboat,
  "cable-car": CableCar,
  ticket: Ticket,
  landmark: Landmark,
  "ferris-wheel": FerrisWheel,
  map: MapIcon,
  mountain: Mountain,
  drama: Drama,
  sparkles: Sparkles,
  "shopping-bag": ShoppingBag,
  gift: Gift,
  shirt: Shirt,
  luggage: Luggage,
  smartphone: Smartphone,
  wifi: Wifi,
  "heart-pulse": HeartPulse,
  pill: Pill,
  "shield-check": ShieldCheck,
  stamp: Stamp,
  banknote: Banknote,
  "hand-coins": HandCoins,
  "washing-machine": WashingMachine,
  "soap-dispenser-droplet": Droplets,
  baby: Baby,
  camera: Camera,
  "circle-ellipsis": CircleEllipsis,
};

const COLOR_BADGE_STYLES: Record<string, React.CSSProperties> = {
  terracotta: { backgroundColor: "var(--cat-terracotta)" },
  teal: { backgroundColor: "var(--cat-teal)" },
  indigo: { backgroundColor: "var(--cat-indigo)" },
  sky: { backgroundColor: "var(--cat-sky)" },
  ochre: { backgroundColor: "var(--cat-ochre)" },
  emerald: { backgroundColor: "var(--cat-emerald)" },
  rose: { backgroundColor: "var(--cat-rose)" },
  violet: { backgroundColor: "var(--cat-violet)" },
  slate: { backgroundColor: "var(--cat-slate)" },
  neutral: { backgroundColor: "var(--cat-slate)" },
};

interface CategoryIconProps {
  categorySlug: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/** Bare glyph for chart callouts and other components that own their colored surface. */
export function CategoryGlyph({ categorySlug, className }: { categorySlug: string; className?: string }) {
  const cat = getCategoryBySlug(categorySlug);
  const Icon = (cat ? ICON_BY_NAME[cat.icon] : undefined) ?? CircleEllipsis;
  return <Icon className={className} strokeWidth={2} aria-hidden="true" />;
}

export function CategoryIcon({
  categorySlug,
  size = "md",
  className,
}: CategoryIconProps) {
  const cat = getCategoryBySlug(categorySlug);
  const IconComp =
    (cat ? ICON_BY_NAME[cat.icon] : undefined) ?? CircleEllipsis;
  const badgeStyle =
    (cat ? COLOR_BADGE_STYLES[cat.color_token] : undefined) ??
    COLOR_BADGE_STYLES.slate;

  const boxSize =
    size === "sm"
      ? "size-8 rounded-full"
      : size === "lg"
        ? "size-12 rounded-full"
        : "size-10 rounded-full";

  const glyphSize =
    size === "sm" ? "size-4" : size === "lg" ? "size-5" : "size-[18px]";

  return (
    <span
      aria-hidden="true"
      style={badgeStyle}
      className={cn(
        "inline-flex shrink-0 items-center justify-center text-white shadow-[inset_0_1.5px_1px_rgb(255_255_255/0.38),0_2px_6px_rgb(11_21_32/0.16)]",
        boxSize,
        className
      )}
    >
      <IconComp className={glyphSize} strokeWidth={2.1} />
    </span>
  );
}
