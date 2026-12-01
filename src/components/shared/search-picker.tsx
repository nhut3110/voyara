"use client";

import * as React from "react";
import { Check, ChevronDown, Clock3, MapPin, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RequiredMark } from "@/components/shared/required-mark";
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
import { useAppLocale } from "@/i18n/client";
import { normalizeSearch } from "@/lib/travel-options";
import { cn } from "@/lib/utils";

export interface PickerOption {
  value: string;
  label: string;
  description?: string;
  keywords?: string;
}

export function SearchPicker({
  id,
  label,
  value,
  options,
  onChange,
  placeholder,
  searchPlaceholder,
  suggestions = [],
  allowCustom = false,
  icon = "location",
  disabled = false,
  required = false,
}: {
  id: string;
  label: string;
  value: string;
  options: PickerOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  suggestions?: string[];
  allowCustom?: boolean;
  icon?: "location" | "clock";
  disabled?: boolean;
  required?: boolean;
}) {
  const locale = useAppLocale();
  const isEn = locale === "en";
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const selected = options.find((o) => o.value === value);
  const Icon = icon === "clock" ? Clock3 : MapPin;
  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
  };
  const ordered = [
    ...options.filter((o) => suggestions.includes(o.value)),
    ...options.filter((o) => !suggestions.includes(o.value)),
  ];

  const effectivePlaceholder = placeholder ?? (isEn ? "Select…" : "Chọn…");
  const effectiveSearchPlaceholder =
    searchPlaceholder ?? (isEn ? "Search…" : "Tìm kiếm…");

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}{required && <RequiredMark />}</Label>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setSearch("");
        }}
      >
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
              aria-required={required || undefined}
            aria-expanded={open}
            disabled={disabled}
            className="relative h-11 w-full min-w-0 justify-start gap-2 rounded-xl pr-10 pl-3.5 text-base lg:text-sm font-normal"
          >
            <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span
              className={cn(
                "min-w-0 flex-1 truncate text-left",
                !value && "text-muted-foreground"
              )}
            >
              {selected?.label || value || effectivePlaceholder}
            </span>
            <ChevronDown
              className="pointer-events-none absolute top-1/2 right-3 size-4 shrink-0 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          collisionPadding={16}
          className="liquid-glass w-[var(--radix-popover-trigger-width)] min-w-64 p-0"
        >
          <Command
            className="bg-transparent"
            filter={(text, query) =>
              normalizeSearch(text).includes(normalizeSearch(query)) ? 1 : 0
            }
          >
            <CommandInput
              value={search}
              onValueChange={setSearch}
              placeholder={effectiveSearchPlaceholder}
              aria-label={effectiveSearchPlaceholder}
            />
            <CommandList className="max-h-[min(20rem,var(--radix-popover-content-available-height))]">
              <CommandEmpty>
                {isEn ? "No matching option." : "Không tìm thấy lựa chọn phù hợp."}
              </CommandEmpty>
              {allowCustom &&
                search.trim() &&
                !options.some(
                  (o) =>
                    normalizeSearch(o.label) === normalizeSearch(search.trim())
                ) && (
                  <CommandItem
                    value={search}
                    onSelect={() => pick(search.trim())}
                  >
                    <Plus className="size-4 text-primary" />
                    <span>
                      {isEn
                        ? `Use “${search.trim()}”`
                        : `Dùng “${search.trim()}”`}
                    </span>
                  </CommandItem>
                )}
              <CommandGroup
                heading={
                  search
                    ? isEn
                      ? "Results"
                      : "Kết quả"
                    : suggestions.length
                      ? isEn
                        ? "Suggested & all options"
                        : "Gợi ý & tất cả lựa chọn"
                      : isEn
                        ? "Choose from list"
                        : "Chọn từ danh sách"
                }
              >
                {ordered.map((option) => (
                  <CommandItem
                    key={option.value}
                    value={`${option.value} ${option.label} ${option.description || ""} ${option.keywords || ""}`}
                    onSelect={() => pick(option.value)}
                    aria-selected={value === option.value}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">
                        {option.label}
                      </span>
                      {option.description && (
                        <span className="block text-xs leading-5 text-muted-foreground">
                          {option.description}
                        </span>
                      )}
                    </span>
                    {value === option.value && (
                      <Check
                        className="size-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
