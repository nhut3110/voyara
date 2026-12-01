"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAppLocale } from "@/i18n/client";
import type { PayerInputWire } from "@/lib/payer-and-note";

interface SpaceMemberOption {
  user_id: string;
  display_name: string;
}

interface PayerPickerProps {
  id: string;
  actorUserId: string;
  members: SpaceMemberOption[];
  value: PayerInputWire;
  onChange: (next: PayerInputWire) => void;
  disabled?: boolean;
}

export function PayerPicker({
  id,
  actorUserId,
  members,
  value,
  onChange,
  disabled,
}: PayerPickerProps) {
  const locale = useAppLocale();
  const isEn = locale === "en";

  return (
    <div className="flex flex-col gap-2.5">
      <Label htmlFor={id} className="text-sm font-medium text-foreground">
        {isEn ? "Paid by" : "Người thanh toán"}
      </Label>

      <ToggleGroup
        type="single"
        value={value.kind}
        disabled={disabled}
        onValueChange={(nextKind) => {
          if (nextKind === "member") {
            onChange({
              kind: "member",
              member_user_id: members[0]?.user_id ?? actorUserId,
              name: null,
            });
          } else if (nextKind === "external") {
            onChange({ kind: "external", member_user_id: null, name: "" });
          }
        }}
        aria-label={isEn ? "Payer type" : "Loại người thanh toán"}
        className="w-fit rounded-full bg-muted p-1"
      >
        <ToggleGroupItem value="member" className="rounded-full px-3.5 text-sm">
          {isEn ? "Trip member" : "Thành viên"}
        </ToggleGroupItem>
        <ToggleGroupItem
          value="external"
          className="rounded-full px-3.5 text-sm"
        >
          {isEn ? "Someone else" : "Nhập tên khác"}
        </ToggleGroupItem>
      </ToggleGroup>

      {value.kind === "member" ? (
        <Select
          disabled={disabled}
          value={value.member_user_id ?? actorUserId}
          onValueChange={(uid) =>
            onChange({ kind: "member", member_user_id: uid, name: null })
          }
        >
          <SelectTrigger id={id}>
            <SelectValue
              placeholder={isEn ? "Choose member…" : "Chọn thành viên…"}
            />
          </SelectTrigger>
          <SelectContent>
            {members.map((m) => (
              <SelectItem key={m.user_id} value={m.user_id}>
                {m.user_id === actorUserId
                  ? `${m.display_name} (${isEn ? "You" : "Bạn"})`
                  : m.display_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <div className="flex flex-col gap-1.5">
          <Input
            id={id}
            type="text"
            disabled={disabled}
            maxLength={80}
            value={value.name ?? ""}
            placeholder={
              isEn ? "e.g. Tour guide, Alex…" : "Ví dụ: Hướng dẫn viên Minh…"
            }
            onChange={(e) =>
              onChange({
                kind: "external",
                member_user_id: null,
                name: e.target.value,
              })
            }
          />
        </div>
      )}
    </div>
  );
}
