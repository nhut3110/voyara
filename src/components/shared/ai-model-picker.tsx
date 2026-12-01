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
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandItem,
} from "@/components/ui/command";
export function AiModelPicker({
  value,
  models,
  onChange,
  disabled,
  isEn,
}: {
  value: string;
  models: string[];
  onChange: (id: string) => void;
  disabled?: boolean;
  isEn: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="space-y-2">
      <Label htmlFor="ai-model-select">Model</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id="ai-model-select"
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className="min-h-11 h-auto w-full justify-between gap-2 py-2 text-left"
          >
            <span className="min-w-0 break-all whitespace-normal">
              {value || (isEn ? "Select model" : "Chọn model")}
            </span>
            <ChevronsUpDown className="size-4 shrink-0" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="w-[min(28rem,calc(100vw-2rem))] p-0"
          align="start"
        >
          <Command>
            <CommandInput
              placeholder={isEn ? "Search models…" : "Tìm model…"}
            />
            <CommandList>
              <CommandEmpty>
                {isEn ? "No models found" : "Không tìm thấy model"}
              </CommandEmpty>
              {models.map((model) => (
                <CommandItem
                  key={model}
                  value={model}
                  onSelect={() => {
                    onChange(model);
                    setOpen(false);
                  }}
                  className="min-h-11"
                >
                  <span className="min-w-0 flex-1 break-all">{model}</span>
                  {model === value && (
                    <Check className="size-4 shrink-0 text-primary" />
                  )}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
