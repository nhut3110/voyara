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
import {
  getCurrencyByCode,
  SELECTABLE_CURRENCIES,
} from "@/lib/catalogs";
import { cn } from "@/lib/utils";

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
    new Set(quickCodes.map((c) => c.trim().toUpperCase()).filter(Boolean))
  );

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </Label>

      {uniqueQuick.length > 0 && !disabled && (
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Tiền tệ thường dùng trong chuyến đi"
        >
          {uniqueQuick.map((code) => {
            const active = code === value.toUpperCase();
            return (
              <Button
                key={code}
                type="button"
                variant={active ? "default" : "secondary"}
                size="sm"
                className="min-h-11 px-3.5"
                onClick={() => onChange(code)}
                aria-pressed={active}
              >
                {active && <Check className="mr-1 size-4" aria-hidden="true" />}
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
            aria-expanded={open}
            disabled={disabled}
            className="min-h-11 w-full justify-between border-input bg-card px-3.5 text-base font-normal text-foreground"
          >
            <span className="truncate text-left">
              {selected ? (
                <>
                  <strong className="font-semibold">{selected.code}</strong>
                  <span className="text-muted-foreground">
                    {" "}
                    — {selected.name}
                  </span>
                </>
              ) : (
                "Chọn mã tiền tệ..."
              )}
            </span>
            <ChevronsUpDown
              className="ml-2 size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[min(22rem,calc(100vw-2rem))] p-0"
        >
          <Command>
            <CommandInput placeholder="Tìm mã ISO 4217 (VND, CNY, JPY, EUR...)" />
            <CommandList>
              <CommandEmpty>Không tìm thấy mã tiền tệ phù hợp.</CommandEmpty>
              <CommandGroup heading="Danh mục tiền tệ ISO 4217">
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
                          isSelected ? "opacity-100" : "opacity-0"
                        )}
                        aria-hidden="true"
                      />
                      <span className="w-12 shrink-0 font-semibold text-foreground">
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

      {helperText && (
        <p className="text-sm text-muted-foreground">{helperText}</p>
      )}
    </div>
  );
}
