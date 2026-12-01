"use client";

import { useMemo } from "react";
import { SearchPicker } from "@/components/shared/search-picker";
import { useAppLocale } from "@/i18n/client";
import { COUNTRIES, TIMEZONES } from "@/lib/travel-options";

export function TimezonePicker({
  id,
  value,
  onChange,
  preferred = [],
  date,
  disabled,
  required = false,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  preferred?: string[];
  date?: string;
  disabled?: boolean;
  required?: boolean;
}) {
  const locale = useAppLocale();
  const isEn = locale === "en";

  const options = useMemo(
    () =>
      TIMEZONES.map((tz) => {
        let offset = `UTC${tz.offset}`;
        try {
          const reference = date ? new Date(`${date}T12:00:00Z`) : new Date();
          offset =
            new Intl.DateTimeFormat("en", {
              timeZone: tz.id,
              timeZoneName: "shortOffset",
            })
              .formatToParts(reference)
              .find((p) => p.type === "timeZoneName")
              ?.value.replace("GMT", "UTC") || offset;
        } catch {
          /* Keep catalog fallback */
        }
        return {
          value: tz.id,
          label:
            tz.id.split("/").slice(1).join(" / ").replaceAll("_", " ") || tz.id,
          description: `${tz.id} · ${offset}`,
          keywords: tz.countries
            .map((code) => COUNTRIES.find((c) => c.code === code)?.name || code)
            .join(" "),
        };
      }),
    [date]
  );

  return (
    <SearchPicker
      id={id}
      required={required}
      label={isEn ? "Destination timezone" : "Múi giờ điểm đến"}
      icon="clock"
      value={value}
      options={
        options.some((o) => o.value === value)
          ? options
          : [
              {
                value,
                label:
                  value.split("/").slice(1).join(" / ").replaceAll("_", " ") ||
                  value,
                description: value,
                keywords: "",
              },
              ...options,
            ]
      }
      onChange={onChange}
      suggestions={[value, ...preferred]}
      disabled={disabled}
      searchPlaceholder={
        isEn ? "Search city or timezone…" : "Tìm thành phố hoặc múi giờ…"
      }
    />
  );
}
