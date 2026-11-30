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
  Droplets,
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

const COLOR_SURFACE_CLASSES: Record<string, string> = {
  terracotta: "bg-accent text-accent-foreground",
  teal: "bg-secondary text-secondary-foreground",
  indigo: "bg-info text-info-foreground",
  sky: "bg-info text-info-foreground",
  ochre: "bg-warning text-warning-foreground",
  emerald: "bg-success text-success-foreground",
  rose: "bg-accent text-accent-foreground",
  violet: "bg-muted text-foreground",
  slate: "bg-muted text-foreground",
  neutral: "bg-muted text-muted-foreground",
};

interface CategoryIconProps {
  categorySlug: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function CategoryIcon({
  categorySlug,
  size = "md",
  className,
}: CategoryIconProps) {
  const cat = getCategoryBySlug(categorySlug);
  const IconComp =
    (cat ? ICON_BY_NAME[cat.icon] : undefined) ?? CircleEllipsis;
  const surfaceClass =
    (cat ? COLOR_SURFACE_CLASSES[cat.color_token] : undefined) ??
    "bg-muted text-foreground";

  const boxSize =
    size === "sm"
      ? "size-8 rounded-md"
      : size === "lg"
        ? "size-12 rounded-lg"
        : "size-10 rounded-md";

  const glyphSize =
    size === "sm" ? "size-4" : size === "lg" ? "size-6" : "size-5";

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center",
        boxSize,
        surfaceClass,
        className
      )}
    >
      <IconComp className={glyphSize} strokeWidth={2} />
    </span>
  );
}
