import fs from "node:fs";

const currencies = JSON.parse(
  fs.readFileSync("docs/contracts/currencies.json", "utf8")
);
const categories = JSON.parse(
  fs.readFileSync("docs/contracts/categories.json", "utf8")
);

const esc = (s) =>
  s === null || s === undefined
    ? "NULL"
    : `'${String(s).replaceAll("'", "''")}'`;

const escArr = (arr) => `ARRAY[${arr.map(esc).join(", ")}]::text[]`;

let sql =
  "-- Voyara v1 Migration 04: Deterministic ISO 4217 currency catalog, 44 categories, and private Storage buckets\n\n";

sql +=
  "INSERT INTO public.currency_catalog (code, numeric_code, name, minor_units, selectable, excluded_reason, catalog_version) VALUES\n";
sql += currencies.currencies
  .map(
    (c) =>
      `  (${esc(c.code)}, ${esc(c.numeric_code)}, ${esc(c.name)}, ${c.minor_units === null || c.minor_units === undefined ? "NULL" : c.minor_units}, ${c.selectable ? "true" : "false"}, ${esc(c.excluded_reason)}, ${esc(currencies.version)})`
  )
  .join(",\n");
sql +=
  "\nON CONFLICT (code) DO UPDATE SET\n  numeric_code = EXCLUDED.numeric_code,\n  name = EXCLUDED.name,\n  minor_units = EXCLUDED.minor_units,\n  selectable = EXCLUDED.selectable,\n  excluded_reason = EXCLUDED.excluded_reason,\n  catalog_version = EXCLUDED.catalog_version;\n\n";

sql +=
  "INSERT INTO public.categories (slug, label_vi, label_en, icon_name, color_token, category_group, aliases, sort_order, active, catalog_version) VALUES\n";
sql += categories.categories
  .map(
    (c) =>
      `  (${esc(c.slug)}, ${esc(c.label_vi)}, ${esc(c.label_en)}, ${esc(c.icon)}, ${esc(c.color_token)}, ${esc(c.group)}, ${escArr(c.aliases || [])}, ${c.sort_order}, true, ${esc(categories.version)})`
  )
  .join(",\n");
sql +=
  "\nON CONFLICT (slug) DO UPDATE SET\n  label_vi = EXCLUDED.label_vi,\n  label_en = EXCLUDED.label_en,\n  icon_name = EXCLUDED.icon_name,\n  color_token = EXCLUDED.color_token,\n  category_group = EXCLUDED.category_group,\n  aliases = EXCLUDED.aliases,\n  sort_order = EXCLUDED.sort_order,\n  catalog_version = EXCLUDED.catalog_version;\n\n";

sql += `DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'storage' AND c.relname = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES
      ('voyara-images', 'voyara-images', false, 3145728, ARRAY['image/webp', 'image/jpeg', 'image/png']),
      ('voyara-quarantine', 'voyara-quarantine', false, 3145728, ARRAY['image/webp', 'image/jpeg', 'image/png'])
    ON CONFLICT (id) DO UPDATE SET
      public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
  END IF;
END
$$;
`;

fs.writeFileSync(
  "supabase/migrations/20261130000400_seed_catalogs_and_buckets.sql",
  sql
);
console.log(
  `Generated catalog seed: ${currencies.currencies.length} currencies, ${categories.categories.length} categories`
);
