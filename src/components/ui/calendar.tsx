"use client";
import { DayPicker } from "react-day-picker";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Calendar({ className, classNames, ...props }: React.ComponentProps<typeof DayPicker>) {
  return <DayPicker showOutsideDays className={cn("relative p-2", className)} classNames={{
    months: "flex flex-col gap-5 sm:flex-row", month: "space-y-3 w-full",
    month_caption: "flex h-11 items-center justify-center font-semibold text-sm",
    nav: "absolute inset-x-2 top-2 flex justify-between", button_previous: cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-11"),
    button_next: cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-11"),
    chevron: "size-4 fill-current", month_grid: "w-full border-collapse",
    weekdays: "flex", weekday: "w-11 text-center text-xs font-normal text-muted-foreground py-2",
    week: "flex w-full", day: "relative size-11 text-center text-sm p-0",
    day_button: cn(buttonVariants({ variant: "ghost" }), "size-11 p-0 font-normal rounded-lg"),
    selected: "[&>button]:bg-primary [&>button]:text-primary-foreground",
    range_middle: "bg-primary/15 [&>button]:bg-transparent [&>button]:text-foreground [&>button]:rounded-none",
    range_start: "bg-primary/15 rounded-l-lg", range_end: "bg-primary/15 rounded-r-lg",
    today: "[&>button]:underline [&>button]:underline-offset-4",
    outside: "text-muted-foreground opacity-40", disabled: "opacity-30", hidden: "invisible",
    ...classNames,
  }} {...props} />;
}
