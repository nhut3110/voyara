"use client";
import * as React from "react";
import { Check, ChevronsUpDown, Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandInput, CommandList, CommandItem } from "@/components/ui/command";
import { normalizeSearch } from "@/lib/travel-options";

export function TripCitiesPicker({ country, value, onChange, isEn }: { country: string; value: string[]; onChange: (cities: string[]) => void; isEn: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [options, setOptions] = React.useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true); setFailed(false);
      try {
        const response = await fetch(`/api/v1/catalog/cities?country=${encodeURIComponent(country)}&q=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (!response.ok) throw new Error("catalog");
        const data = await response.json();
        if (!controller.signal.aborted) setOptions(data.cities);
      } catch { if (!controller.signal.aborted) { setFailed(true); setOptions([]); } }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [country, query, open]);
  const toggle = (name: string) => {
    const existing = value.find(city => normalizeSearch(city) === normalizeSearch(name));
    if (existing) onChange(value.filter(city => city !== existing));
    else if (value.length < 10) onChange([...value, name]);
  };
  const custom = query.trim().slice(0, 120);
  return <div className="min-w-0 space-y-2">
    <Label htmlFor="space-cities">{isEn ? "Cities" : "Các thành phố"}</Label>
    <Popover open={open} onOpenChange={v => { setOpen(v); if (v) { setQuery(""); setOptions([]); } }}>
      <PopoverTrigger asChild><Button id="space-cities" type="button" variant="outline" role="combobox" aria-expanded={open} className="min-h-12 w-full justify-between gap-2 rounded-xl px-3 text-base font-normal shadow-none"><span className="truncate">{value.length ? isEn ? `${value.length} ${value.length === 1 ? "city" : "cities"} selected` : `Đã chọn ${value.length} thành phố` : isEn ? "Add cities to your route" : "Thêm thành phố vào hành trình"}</span><ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" /></Button></PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
        <Command shouldFilter={false}><CommandInput value={query} onValueChange={setQuery} maxLength={120} placeholder={isEn ? "Search or enter a city…" : "Tìm hoặc nhập tên thành phố…"} /><CommandList>
          {loading && <div role="status" className="flex gap-2 p-3 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />{isEn ? "Searching…" : "Đang tìm…"}</div>}
          {!loading && options.map(city => <CommandItem key={city.id} value={city.id} disabled={value.length >= 10 && !value.includes(city.name)} onSelect={() => toggle(city.name)}><span className="flex-1">{city.name}</span>{value.includes(city.name) && <Check className="size-4 text-primary" />}</CommandItem>)}
          {custom && !options.some(city => normalizeSearch(city.name) === normalizeSearch(custom)) && <CommandItem value="custom-city" disabled={value.length >= 10} onSelect={() => { toggle(custom); setQuery(""); }}><Plus className="size-4" />{isEn ? "Add" : "Thêm"} “{custom}”</CommandItem>}
          {!loading && !options.length && <p className="p-3 text-sm text-muted-foreground">{failed ? isEn ? "Search unavailable. Enter a city to add it." : "Chưa tải được danh sách. Bạn vẫn có thể nhập tên để thêm." : isEn ? "Type a city name to add your own." : "Nhập tên để thêm điểm đến riêng."}</p>}
        </CommandList></Command>
        <div className="flex justify-between border-t px-3 py-2 text-xs text-muted-foreground"><a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a><span>{value.length}/10</span></div>
      </PopoverContent>
    </Popover>
    {value.length > 0 && <div className="flex flex-wrap gap-2">{value.map((city, index) => <Button key={city} type="button" variant="secondary" className="h-auto min-h-10 max-w-full gap-2 rounded-lg px-3 py-2 text-sm" onClick={() => toggle(city)} aria-label={`${isEn ? "Remove" : "Bỏ"} ${city}`}><span className="text-xs text-muted-foreground">{index + 1}</span><span className="truncate">{city}</span><X className="size-3.5 shrink-0" /></Button>)}</div>}
  </div>;
}
