"use client";
import * as React from "react";
import { CalendarDays, ArrowRight } from "lucide-react";
import { format, parseISO } from "date-fns";
import { vi, enUS } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { DateRange } from "react-day-picker";

export function TripDateRange({ start, end, isEn, onChange }: { start: string; end: string; isEn: boolean; onChange: (start: string, end: string) => void }) {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<DateRange | undefined>();
  const locale = isEn ? enUS : vi;
  const selected = draft || { from: parseISO(start), to: parseISO(end) };
  return <Popover open={open} onOpenChange={value => { setOpen(value); if (value) setDraft({ from: undefined, to: undefined }); }}>
    <PopoverTrigger asChild><Button type="button" variant="outline" className="h-auto min-h-16 w-full justify-start gap-3 rounded-xl px-4 py-3 text-left shadow-none" aria-label={isEn ? "Choose travel dates" : "Chọn khoảng ngày chuyến đi"}>
      <CalendarDays className="size-5 shrink-0 text-primary" />
      <span className="min-w-0 flex-1"><span className="block text-xs font-normal text-muted-foreground">{isEn ? "Departure" : "Ngày đi"}</span><span className="block text-sm font-semibold">{format(parseISO(start), "dd MMM yyyy", { locale })}</span></span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1"><span className="block text-xs font-normal text-muted-foreground">{isEn ? "Return" : "Ngày về"}</span><span className="block text-sm font-semibold">{format(parseISO(end), "dd MMM yyyy", { locale })}</span></span>
    </Button></PopoverTrigger>
    <PopoverContent className="w-auto max-w-[calc(100vw-2rem)] p-0" align="center">
      <Calendar mode="range" locale={locale} selected={selected} defaultMonth={parseISO(start)} max={365} onSelect={range => { setDraft(range); }} />
      <div className="flex items-center justify-between gap-3 border-t p-3"><span aria-live="polite" className="text-xs text-muted-foreground">{selected.from && selected.to ? `${format(selected.from, "dd/MM")} – ${format(selected.to, "dd/MM")}` : isEn ? "Choose return date" : "Chọn ngày về"}</span><Button type="button" size="sm" disabled={!selected.from || !selected.to} onClick={() => { if (selected.from && selected.to) { onChange(format(selected.from, "yyyy-MM-dd"), format(selected.to, "yyyy-MM-dd")); setOpen(false); } }}>{isEn ? "Apply" : "Áp dụng"}</Button></div>
    </PopoverContent>
  </Popover>;
}
