"use client";

import * as React from "react";
import { Check, ChevronDown } from "lucide-react";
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
import { getCurrencyByCode, SELECTABLE_CURRENCIES } from "@/lib/catalogs";
import { cn } from "@/lib/utils";
import { normalizeSearch } from "@/lib/travel-options";

const currencyNames = new Intl.DisplayNames(["vi"], { type: "currency" });

interface CurrencyComboboxProps {
  id: string;
  label: string;
  value: string;
  onChange: (code: string) => void;
  quickCodes?: string[];
  disabled?: boolean;
  helperText?: string;
  className?: string;
}

export function CurrencyCombobox({
  id,
  label,
  value,
  onChange,
  quickCodes = [],
  disabled,
  helperText,
  className,
}: CurrencyComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const selected = getCurrencyByCode(value);
  const uniqueQuick = Array.from(
    new Set(quickCodes.map((c) => c.trim().toUpperCase()).filter(Boolean)),
  );

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </Label>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className="relative h-12 w-full min-w-0 justify-start gap-2 border-input bg-card py-2.5 pr-11 pl-3.5 text-base font-normal text-foreground"
          >
            <span className="min-w-0 flex-1 truncate text-left">
              {selected ? (
                <>
                  <strong className="font-semibold">{selected.code}</strong>
                  <span className="text-muted-foreground">
                    {" "}
                    · {currencyNames.of(selected.code) || selected.name}
                  </span>
                </>
              ) : (
                "Chọn mã tiền tệ..."
              )}
            </span>
            <ChevronDown
              className="pointer-events-none absolute top-1/2 right-3.5 size-5 shrink-0 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[var(--radix-popover-trigger-width)] min-w-64 p-0"
        >
          <Command
            filter={(text, query) =>
              normalizeSearch(text).includes(normalizeSearch(query)) ? 1 : 0
            }
          >
            <CommandInput placeholder="Tìm tiền tệ…" aria-label="Tìm tiền tệ" />
            <CommandList>
              <CommandEmpty>Không tìm thấy mã tiền tệ phù hợp.</CommandEmpty>
              <CommandGroup heading="Chọn tiền tệ">
                {[
                  ...SELECTABLE_CURRENCIES.filter((c) =>
                    uniqueQuick.includes(c.code),
                  ),
                  ...SELECTABLE_CURRENCIES.filter(
                    (c) => !uniqueQuick.includes(c.code),
                  ),
                ].map((cur) => {
                  const isSelected = cur.code === value.toUpperCase();
                  return (
                    <CommandItem
                      key={cur.code}
                      value={`${cur.code} ${currencyNames.of(cur.code)} ${cur.name} ${cur.territories.join(" ")}`}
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
                      <span className="w-12 shrink-0 font-semibold text-foreground">
                        {cur.code}
                      </span>
                      <span className="truncate text-muted-foreground">
                        {currencyNames.of(cur.code) || cur.name}
                      </span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {helperText && (
        <p className="text-sm text-muted-foreground">{helperText}</p>
      )}
    </div>
  );
}
