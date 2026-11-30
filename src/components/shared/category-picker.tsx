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
  CATEGORY_GROUP_LABELS_VI,
  getCategoryBySlug,
  PRIORITY_CATEGORY_SLUGS,
} from "@/lib/catalogs";
import { cn } from "@/lib/utils";

interface CategoryPickerProps {
  id: string;
  value: string;
  onChange: (slug: string) => void;
  onPickedFocusAmount?: () => void;
  disabled?: boolean;
  className?: string;
}

export function CategoryPicker({
  id,
  value,
  onChange,
  onPickedFocusAmount,
  disabled,
  className,
}: CategoryPickerProps) {
  const [open, setOpen] = React.useState(false);
  const selected = getCategoryBySlug(value);

  const grouped = React.useMemo(() => {
    const map = new Map<string, typeof CATEGORIES[number][]>();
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
    <div className={cn("flex flex-col gap-2.5", className)}>
      <Label htmlFor={id} className="text-sm font-medium text-foreground">
        Danh mục chi tiêu
      </Label>

      <div
        role="group"
        aria-label="Danh mục phổ biến"
        className="grid grid-cols-2 gap-2 sm:grid-cols-3"
      >
        {PRIORITY_CATEGORY_SLUGS.map((slug) => {
          const cat = getCategoryBySlug(slug);
          if (!cat) return null;
          const active = value === slug;
          return (
            <Button
              key={slug}
              type="button"
              variant={active ? "default" : "outline"}
              disabled={disabled}
              aria-pressed={active}
              onClick={() => handleSelect(slug)}
              className={cn(
                "min-h-11 justify-start gap-2 px-3 text-left text-sm",
                !active && "border-input bg-card text-foreground"
              )}
            >
              <CategoryIcon
                categorySlug={slug}
                size="sm"
                className={cn(
                  "size-6",
                  active && "bg-primary-foreground/20 text-primary-foreground"
                )}
              />
              <span className="truncate">{cat.label_vi}</span>
            </Button>
          );
        })}
      </div>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className="min-h-11 w-full justify-between border-input bg-card px-3.5 text-base font-normal text-foreground"
          >
            <span className="flex items-center gap-2.5 truncate">
              {selected && <CategoryIcon categorySlug={selected.slug} size="sm" />}
              <span className="truncate font-medium">
                {selected ? selected.label_vi : "Chọn từ tất cả 44 danh mục..."}
              </span>
            </span>
            <ChevronsUpDown
              className="ml-2 size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[min(24rem,calc(100vw-2rem))] p-0"
        >
          <Command>
            <CommandInput placeholder="Tìm danh mục (lẩu, tàu điện, khách sạn, visa...)" />
            <CommandList>
              <CommandEmpty>Không tìm thấy danh mục phù hợp.</CommandEmpty>
              {grouped.map(([groupKey, items]) => (
                <CommandGroup
                  key={groupKey}
                  heading={CATEGORY_GROUP_LABELS_VI[groupKey] ?? groupKey}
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
                          {cat.label_vi}
                        </span>
                        <Check
                          className={cn(
                            "size-4 shrink-0 text-primary",
                            isSelected ? "opacity-100" : "opacity-0"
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
  );
}
