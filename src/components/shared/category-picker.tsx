"use client";

import * as React from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { CategoryIcon } from "@/components/shared/category-icon";
import {
  CATEGORIES,
  getCategoryBySlug,
  getCategoryGroupLabel,
  getCategoryLabel,
  PRIORITY_CATEGORY_SLUGS,
} from "@/lib/catalogs";
import { useAppLocale, useAppTranslations } from "@/i18n/client";
import { cn } from "@/lib/utils";

interface CategoryPickerProps {
  id: string;
  value: string;
  onChange: (slug: string) => void;
  onPickedFocusAmount?: () => void;
  disabled?: boolean;
  className?: string;
  frequentSlugs?: string[];
}

export function CategoryPicker({
  id,
  value,
  onChange,
  onPickedFocusAmount,
  disabled,
  className,
  frequentSlugs = [],
}: CategoryPickerProps) {
  const [open, setOpen] = React.useState(false);
  const locale = useAppLocale();
  const t = useAppTranslations("expenses");
  const tCommon = useAppTranslations("common");
  const selected = getCategoryBySlug(value);

  const grouped = React.useMemo(() => {
    const map = new Map<string, (typeof CATEGORIES)[number][]>();
    for (const cat of CATEGORIES) {
      const arr = map.get(cat.group) ?? [];
      arr.push(cat);
      map.set(cat.group, arr);
    }
    return Array.from(map.entries());
  }, []);

  const handleSelect = (slug: string) => {
    onChange(slug);
    setOpen(false);
    onPickedFocusAmount?.();
  };

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-sm font-medium text-foreground">
          {t("categoryLabel")}
        </Label>

        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              id={id}
              type="button"
              variant="secondary"
              role="combobox"
              aria-expanded={open}
              disabled={disabled}
              size="sm"
              className="gap-1.5 rounded-full px-3 text-xs font-medium text-primary"
            >
              {selected && (
                <CategoryIcon
                  categorySlug={selected.slug}
                  size="sm"
                  className="size-5"
                />
              )}
              <span className="whitespace-normal text-left">
                {selected
                  ? getCategoryLabel(selected, locale)
                  : t("allCategoriesTrigger", { count: CATEGORIES.length })}
              </span>
              <ChevronsUpDown
                className="size-3.5 shrink-0"
                aria-hidden="true"
              />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className="liquid-glass w-[min(22rem,calc(100vw-2rem))] p-0"
          >
            <Command className="bg-transparent">
              <CommandInput placeholder={`${tCommon("search")}…`} />
              <CommandList>
                <CommandEmpty>—</CommandEmpty>
                {grouped.map(([groupKey, items]) => (
                  <CommandGroup
                    key={groupKey}
                    heading={getCategoryGroupLabel(groupKey, locale)}
                  >
                    {items.map((cat) => {
                      const isSelected = cat.slug === value;
                      return (
                        <CommandItem
                          key={cat.slug}
                          value={`${cat.label_vi} ${cat.label_en} ${cat.aliases.join(" ")}`}
                          onSelect={() => handleSelect(cat.slug)}
                        >
                          <CategoryIcon categorySlug={cat.slug} size="sm" />
                          <span className="flex-1 truncate font-medium text-foreground">
                            {getCategoryLabel(cat, locale)}
                          </span>
                          <Check
                            className={cn(
                              "size-4 shrink-0 text-primary",
                              isSelected ? "opacity-100" : "opacity-0",
                            )}
                            aria-hidden="true"
                          />
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                ))}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>

      <div
        role="group"
        aria-label={t("categoryLabel")}
        className="flex gap-2 overflow-x-auto py-1"
      >
        {Array.from(new Set([...frequentSlugs, ...PRIORITY_CATEGORY_SLUGS]))
          .slice(0, 6)
          .map((slug) => {
            const cat = getCategoryBySlug(slug);
            if (!cat) return null;
            const active = value === slug;
            return (
              <Button
                key={slug}
                type="button"
                variant="outline"
                disabled={disabled}
                aria-pressed={active}
                aria-label={getCategoryLabel(cat, locale)}
                title={getCategoryLabel(cat, locale)}
                onClick={() => handleSelect(slug)}
                className={cn(
                  "size-11 min-h-11 shrink-0 justify-center rounded-xl border p-1 shadow-none",
                  active
                    ? "border-primary/50 bg-primary/5 text-foreground hover:bg-primary/10"
                    : "border-border bg-card/90 text-foreground hover:bg-secondary/65",
                )}
              >
                <CategoryIcon
                  categorySlug={slug}
                  size="sm"
                  className="size-8 shrink-0"
                />
              </Button>
            );
          })}
      </div>
    </div>
  );
}
