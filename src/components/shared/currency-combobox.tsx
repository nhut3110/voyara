"use client";

import * as React from "react";
import { Check, ChevronsUpDown } from "lucide-react";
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
import { getCurrencyByCode, SELECTABLE_CURRENCIES } from "@/lib/catalogs";
import { useAppLocale } from "@/i18n/client";
import { cn } from "@/lib/utils";

interface CurrencyComboboxProps {
  id: string;
  label: string;
  value: string;
  onChange: (code: string) => void;
  quickCodes?: string[];
  disabled?: boolean;
  required?: boolean;
  helperText?: string;
  className?: string;
  compact?: boolean;
}

export function CurrencyCombobox({
  id,
  label,
  value,
  onChange,
  quickCodes = [],
  disabled,
  required = false,
  helperText,
  className,
  compact = false,
}: CurrencyComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const locale = useAppLocale();
  const isEn = locale === "en";
  const selected = getCurrencyByCode(value);
  const uniqueQuick = Array.from(
    new Set(quickCodes.map((c) => c.trim().toUpperCase()).filter(Boolean)),
  );

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
        {required && <RequiredMark />}
      </Label>

      <div className="flex items-center gap-2">
        {uniqueQuick.length > 0 && !disabled && (
          <div
            className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto"
            role="group"
            aria-label={isEn ? "Quick currencies" : "Tiền tệ thường dùng"}
          >
            {uniqueQuick.map((code) => {
              const active = code === value.toUpperCase();
              return (
                <Button
                  key={code}
                  type="button"
                  variant={active ? "default" : "secondary"}
                  size="sm"
                  className="font-code min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 font-semibold"
                  onClick={() => onChange(code)}
                  aria-pressed={active}
                >
                  {active && (
                    <Check className="mr-1 size-3.5" aria-hidden="true" />
                  )}
                  <span>{code}</span>
                </Button>
              );
            })}
          </div>
        )}

        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              id={id}
              type="button"
              variant="outline"
              role="combobox"
              aria-required={required || undefined}
              aria-expanded={open}
              disabled={disabled}
              className={cn(
                "min-h-11 shrink-0 justify-between rounded-full px-3.5 text-sm font-medium text-foreground",
                uniqueQuick.length === 0 || disabled
                  ? "w-full rounded-xl text-base font-normal"
                  : "w-auto",
              )}
            >
              <span className="truncate text-left">
                {uniqueQuick.length === 0 || disabled ? (
                  selected ? (
                    <>
                      <strong className="font-code font-semibold">
                        {selected.code}
                      </strong>
                      <span
                        className={cn(
                          "text-muted-foreground",
                          compact && "hidden",
                        )}
                      >
                        {" "}
                        — {selected.name}
                      </span>
                    </>
                  ) : isEn ? (
                    "Select currency…"
                  ) : (
                    "Chọn tiền tệ…"
                  )
                ) : (
                  <span className="font-medium">
                    {uniqueQuick.includes(value.toUpperCase())
                      ? isEn
                        ? "More"
                        : "Khác"
                      : value.toUpperCase()}
                  </span>
                )}
              </span>
              <ChevronsUpDown
                className="ml-1.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className="liquid-glass w-[min(22rem,calc(100vw-2rem))] p-0"
          >
            <Command className="bg-transparent">
              <CommandInput
                placeholder={
                  isEn
                    ? "Search currency (VND, JPY, USD, EUR…)"
                    : "Tìm mã tiền tệ (VND, CNY, JPY, USD…)"
                }
              />
              <CommandList>
                <CommandEmpty>
                  {isEn
                    ? "No matching currency."
                    : "Không tìm thấy mã tiền tệ."}
                </CommandEmpty>
                <CommandGroup heading="ISO 4217">
                  {SELECTABLE_CURRENCIES.map((cur) => {
                    const isSelected = cur.code === value.toUpperCase();
                    return (
                      <CommandItem
                        key={cur.code}
                        value={`${cur.code} ${cur.name} ${cur.territories.join(" ")}`}
                        onSelect={() => {
                          onChange(cur.code);
                          setOpen(false);
                        }}
                      >
                        <Check
                          className={cn(
                            "size-4 shrink-0 text-primary",
                            isSelected ? "opacity-100" : "opacity-0",
                          )}
                          aria-hidden="true"
                        />
                        <span className="font-code w-12 shrink-0 font-semibold text-foreground">
                          {cur.code}
                        </span>
                        <span className="truncate text-muted-foreground">
                          {cur.name}
                        </span>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>

      {helperText && (
        <p className="text-xs text-muted-foreground">{helperText}</p>
      )}
    </div>
  );
}
