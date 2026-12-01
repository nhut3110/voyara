"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Lock,
  Archive,
  Trash2,
  LogOut,
  ShieldCheck,
  Sparkles,
  RefreshCw,
  FileSpreadsheet,
  UserMinus,
  Loader2,
  CheckCircle2,
  SlidersHorizontal,
  UsersRound,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AiModelPicker } from "@/components/shared/ai-model-picker";
import { GoogleSheetsPicker } from "@/components/shared/google-sheets-picker";
import { CurrencyCombobox } from "@/components/shared/currency-combobox";
import { TimezonePicker } from "@/components/shared/timezone-picker";
import { MoneyInput } from "@/components/shared/money-input";
import { ShareSpaceSheet } from "@/components/shared/share-space-sheet";
import { ImageCaptureField } from "@/components/shared/image-capture-field";
import { OptionalFields } from "@/components/shared/optional-fields";
import { useAppLocale, useAppTranslations } from "@/i18n/client";
import { minorToMajorDecimalString } from "@/lib/money";
import { apiFetch, ClientApiError } from "@/lib/api-client";

interface SpaceDetailForSettings {
  id: string;
  name: string;
  description: string | null;
  cover_attachment_id: string | null;
  start_date: string;
  end_date: string;
  timezone: string;
  home_currency_code: string;
  home_currency_scale: number;
  default_currency_code: string;
  budget_home_minor: string | null;
  status: "active" | "archived";
  ledger_started_at: string | null;
  version: number;
  role: "owner" | "editor" | "viewer";
  trip_currencies: string[];
  members: Array<{
    user_id: string;
    display_name: string;
    role: "owner" | "editor" | "viewer";
    joined_at: string;
  }>;
}

interface OwnerAiSettingsPayload {
  active_profile_id?: string | null;
  profiles?: Array<{
    id: string;
    label: string;
    base_url: string;
    model_id: string;
  }>;
  mode: "inherit" | "custom" | "disabled";
  provider_registry_id: string | null;
  base_url: string | null;
  selected_model_id: string | null;
  allow_editors: boolean;
  auto_execute: boolean;
  quota_enabled: boolean;
  quota_daily_tokens: number;
  daily_turn_limit: number;
  key_present: boolean;
  version: number;
  platform_default_enabled: boolean;
  approved_providers: Array<{ id: string; label: string; base_url: string }>;
}

interface OwnerSheetsStatusPayload {
  feature_enabled: boolean;
  picker_configured: boolean;
  connection: {
    id: string;
    spreadsheet_id: string | null;
    google_account: string | null;
    spreadsheet_title: string | null;
    spreadsheet_url: string | null;
    state: string;
    include_notes: boolean;
    last_synced_at: string | null;
    pending_count: number;
    version: number;
  } | null;
  disclosures: {
    one_way_only: string;
    external_acl: string;
  };
}

export function SpaceSettingsClient({
  space,
  actorUserId,
  isRecentReauth,
  initialAiSettings,
  initialSheetsStatus,
}: {
  space: SpaceDetailForSettings;
  actorUserId: string;
  isRecentReauth: boolean;
  initialAiSettings: OwnerAiSettingsPayload | null;
  initialSheetsStatus: OwnerSheetsStatusPayload | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const locale = useAppLocale();
  const isEn = locale === "en";
  const dateLocale = isEn ? "en-US" : "vi-VN";
  const tSet = useAppTranslations("settings");

  const [activeTab, setActiveTab] = React.useState(() => {
    const tab = searchParams.get("tab");
    return tab && ["general", "members", "ai", "integrations"].includes(tab)
      ? tab
      : "general";
  });
  const isOwner = space.role === "owner";
  const homeFrozen = Boolean(space.ledger_started_at);

  // General form state
  const [name, setName] = React.useState(space.name);
  const [description, setDescription] = React.useState(space.description ?? "");
  const [coverAttachmentId, setCoverAttachmentId] = React.useState(
    space.cover_attachment_id,
  );
  const [spaceVersion, setSpaceVersion] = React.useState(space.version);
  const [generalError, setGeneralError] = React.useState<string | null>(null);
  const [generalConflict, setGeneralConflict] = React.useState<{
    version: number;
    name: string;
  } | null>(null);
  const [startDate, setStartDate] = React.useState(space.start_date);
  const [endDate, setEndDate] = React.useState(space.end_date);
  const [timezone, setTimezone] = React.useState(space.timezone);
  const [homeCurrency, setHomeCurrency] = React.useState(
    space.home_currency_code,
  );
  const [defaultTripCurrency, setDefaultTripCurrency] = React.useState(
    space.default_currency_code,
  );
  const [budgetRaw, setBudgetRaw] = React.useState(() =>
    space.budget_home_minor
      ? minorToMajorDecimalString(
          space.budget_home_minor,
          space.home_currency_scale,
        )
      : "",
  );
  const [budgetMinor, setBudgetMinor] = React.useState<string | null>(
    space.budget_home_minor,
  );
  const [savingGeneral, setSavingGeneral] = React.useState(false);

  // AI Settings form state (write-only API key, cleared after save!)
  const [aiMode, setAiMode] = React.useState<"inherit" | "custom" | "disabled">(
    initialAiSettings?.mode ?? "inherit",
  );
  const [showProviderForm, setShowProviderForm] = React.useState(false);
  const [aiProviderName, setAiProviderName] = React.useState("");
  const [aiBaseUrl, setAiBaseUrl] = React.useState(
    initialAiSettings?.base_url ??
      initialAiSettings?.approved_providers[0]?.base_url ??
      "https://api.openai.com/v1",
  );
  const [aiApiKey, setAiApiKey] = React.useState("");
  const [availableModels, setAvailableModels] = React.useState<string[]>(
    initialAiSettings?.selected_model_id
      ? [initialAiSettings.selected_model_id]
      : [],
  );
  const [selectedModel, setSelectedModel] = React.useState(
    initialAiSettings?.selected_model_id ?? "",
  );
  const [proofId, setProofId] = React.useState<string | null>(null);
  const [allowEditors, setAllowEditors] = React.useState(
    Boolean(initialAiSettings?.allow_editors),
  );
  const [autoExecute, setAutoExecute] = React.useState(
    initialAiSettings?.auto_execute ?? false,
  );
  const [autoBusy, setAutoBusy] = React.useState(false);
  const [quotaEnabled, setQuotaEnabled] = React.useState(
    initialAiSettings?.quota_enabled ?? false,
  );
  const [quotaTurns, setQuotaTurns] = React.useState(
    String(initialAiSettings?.daily_turn_limit ?? 100),
  );
  const [quotaTokens, setQuotaTokens] = React.useState(
    String(initialAiSettings?.quota_daily_tokens ?? 100000),
  );
  const [quotaBusy, setQuotaBusy] = React.useState(false);
  const [aiBusy, setAiBusy] = React.useState(false);

  const [lifecycleBusy, setLifecycleBusy] = React.useState(false);
  const [sheetsBusy, setSheetsBusy] = React.useState(false);
  const [sheetTitle, setSheetTitle] = React.useState(`Voyara · ${space.name}`);
  const [sheetsError, setSheetsError] = React.useState<string | null>(null);

  const sheetAction = async (
    method: "POST" | "PUT" | "PATCH" | "DELETE",
    suffix: string,
    body?: unknown,
  ) => {
    setSheetsBusy(true);
    setSheetsError(null);
    try {
      await apiFetch(
        `/api/v1/spaces/${encodeURIComponent(space.id)}/integrations/google-sheets${suffix}`,
        { method, body },
      );
      toast.success(
        isEn
          ? "Updated Google Sheets connection."
          : "Đã cập nhật kết nối Google Sheets.",
      );
      router.refresh();
    } catch (error) {
      setSheetsError(
        error instanceof Error
          ? error.message
          : isEn
            ? "Could not update Google Sheets."
            : "Không thể cập nhật Google Sheets.",
      );
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleTriggerReauth = async () => {
    const res = await apiFetch<{ authorize_url: string }>(
      "/api/v1/auth/reauth",
      {
        method: "POST",
        body: { return_path: `/s/${space.id}/settings?tab=${activeTab}` },
      },
    );
    window.location.assign(res.authorize_url);
  };

  const handleSaveGeneral = async (
    e?: React.FormEvent,
    overrideVersion?: number,
  ) => {
    e?.preventDefault();
    if (
      !name.trim() ||
      name.trim().length > 80 ||
      !startDate ||
      !endDate ||
      endDate < startDate
    ) {
      setGeneralError(
        isEn
          ? "Please check the trip name (1–80 chars) and ensure the end date is not before the start date."
          : "Kiểm tra tên chuyến đi (1–80 ký tự) và ngày kết thúc không trước ngày bắt đầu.",
      );
      return;
    }
    if (budgetRaw.trim() && budgetMinor === null) {
      setGeneralError(
        isEn
          ? "Invalid budget amount. Please fix it before saving."
          : "Ngân sách không hợp lệ. Hãy sửa số tiền trước khi lưu.",
      );
      return;
    }
    setSavingGeneral(true);
    setGeneralError(null);
    try {
      const tripCodes = Array.from(
        new Set([
          ...space.trip_currencies,
          defaultTripCurrency.toUpperCase(),
          homeCurrency.toUpperCase(),
        ]),
      );
      const updated = await apiFetch<{ space: { version: number } }>(
        `/api/v1/spaces/${encodeURIComponent(space.id)}`,
        {
          method: "PATCH",
          body: {
            expected_version: overrideVersion ?? spaceVersion,
            name: name.trim(),
            description: description.trim() || null,
            cover_attachment_id: coverAttachmentId,
            start_date: startDate,
            end_date: endDate,
            home_currency_code: homeFrozen ? undefined : homeCurrency,
            trip_currency_codes: tripCodes,
            default_currency_code: defaultTripCurrency,
            budget_home_minor: budgetMinor,
            timezone,
          },
        },
      );
      setSpaceVersion(updated.space.version);
      setGeneralConflict(null);
      toast.success(
        isEn ? "Trip details updated." : "Đã cập nhật thông tin chuyến đi.",
      );
      router.refresh();
    } catch (err) {
      const fallback = isEn ? "Could not update trip." : "Không thể cập nhật.";
      setGeneralError(err instanceof Error ? err.message : fallback);
      if (err instanceof ClientApiError && err.code === "VERSION_CONFLICT") {
        try {
          const latest = await apiFetch<{
            space: { version: number; name: string };
          }>(`/api/v1/spaces/${encodeURIComponent(space.id)}`);
          setGeneralConflict(latest.space);
        } catch {
          /* Keep draft and original failure visible. */
        }
      }
      toast.error(err instanceof Error ? err.message : fallback);
    } finally {
      setSavingGeneral(false);
    }
  };

  const handleTestAiProvider = async () => {
    setAiBusy(true);
    try {
      const res = await apiFetch<{
        models: string[];
        proof_id: string | null;
      }>(`/api/v1/spaces/${encodeURIComponent(space.id)}/ai/test`, {
        method: "POST",
        body: {
          base_url: aiBaseUrl.trim(),
          api_key: aiApiKey.trim(),
          model_id: selectedModel || undefined,
        },
      });
      setAvailableModels(res.models);
      if (!selectedModel && res.models[0]) {
        setSelectedModel(res.models[0]);
      }
      setProofId(res.proof_id);
      toast.success(
        res.proof_id
          ? isEn
            ? "Connection & tool-calling verified!"
            : "Đã xác minh kết nối & hỗ trợ tool-calling!"
          : isEn
            ? `Loaded ${res.models.length} models. Select one and click Test again to verify.`
            : `Đã tải ${res.models.length} model. Hãy chọn 1 model và bấm Kiểm tra lại để nhận chứng thực.`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "AI connection test failed."
            : "Kiểm tra kết nối AI thất bại.",
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleSaveAiSettings = async () => {
    if (!initialAiSettings) return;
    setAiBusy(true);
    try {
      if (
        aiMode === "custom" &&
        !aiApiKey.trim() &&
        initialAiSettings.active_profile_id
      ) {
        await apiFetch(`/api/v1/spaces/${space.id}/ai/providers`, {
          method: "POST",
          body: {
            action: "activate",
            profile_id: initialAiSettings.active_profile_id,
            expected_version: initialAiSettings.version,
            allow_editors: allowEditors,
          },
        });
        toast.success(isEn ? "Saved AI settings" : "Đã lưu cấu hình AI");
        router.refresh();
        return;
      }
      if (aiMode === "custom") {
        if (!proofId) {
          toast.error(
            isEn
              ? "Please test and verify the selected model before saving."
              : "Vui lòng bấm Kiểm tra & xác minh model trước khi lưu.",
          );
          setAiBusy(false);
          return;
        }
        await apiFetch(
          `/api/v1/spaces/${encodeURIComponent(space.id)}/ai/settings`,
          {
            method: "PUT",
            body: {
              mode: "custom",
              provider_name: aiProviderName.trim() || undefined,
              base_url: aiBaseUrl.trim(),
              api_key: aiApiKey.trim(),
              model_id: selectedModel,
              proof_id: proofId,
              allow_editors: allowEditors,
              expected_version: initialAiSettings.version,
            },
          },
        );
        // Immediately scrub plaintext API key from component state/DOM!
        setAiApiKey("");
        setAiProviderName("");
        setShowProviderForm(false);
        setProofId(null);
      } else {
        await apiFetch(
          `/api/v1/spaces/${encodeURIComponent(space.id)}/ai/settings`,
          {
            method: "PUT",
            body: {
              mode: aiMode,
              allow_editors: allowEditors,
              expected_version: initialAiSettings.version,
            },
          },
        );
      }
      toast.success(
        isEn
          ? "Saved AI settings securely to Vault."
          : "Đã lưu cấu hình AI an toàn vào Vault.",
      );
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Could not save AI settings."
            : "Không thể lưu cấu hình AI.",
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleRemoveMember = async (memberUserId: string) => {
    try {
      await apiFetch(
        `/api/v1/spaces/${encodeURIComponent(space.id)}/members/${encodeURIComponent(memberUserId)}`,
        { method: "DELETE" },
      );
      toast.success(
        isEn ? "Removed member from trip." : "Đã gỡ thành viên khỏi chuyến đi.",
      );
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Could not remove member."
            : "Không thể gỡ thành viên.",
      );
    }
  };

  const handleLeaveSpace = async () => {
    setLifecycleBusy(true);
    try {
      await apiFetch(`/api/v1/spaces/${encodeURIComponent(space.id)}/leave`, {
        method: "POST",
      });
      toast.success(isEn ? "You left the trip." : "Bạn đã rời khỏi chuyến đi.");
      router.push("/spaces");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Could not leave space."
            : "Không thể rời space.",
      );
      setLifecycleBusy(false);
    }
  };

  const handleArchiveToggle = async () => {
    setLifecycleBusy(true);
    try {
      const endpoint = space.status === "active" ? "archive" : "unarchive";
      const updated = await apiFetch<{ space: { version: number } }>(
        `/api/v1/spaces/${encodeURIComponent(space.id)}/${endpoint}`,
        {
          method: "POST",
          body: { expected_version: spaceVersion },
        },
      );
      setSpaceVersion(updated.space.version);
      toast.success(
        space.status === "active"
          ? isEn
            ? "Trip archived (read-only)."
            : "Đã chuyển chuyến đi sang Lưu trữ (chỉ đọc)."
          : isEn
            ? "Trip reopened."
            : "Đã mở lại chuyến đi.",
      );
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Could not update trip status."
            : "Không thể cập nhật trạng thái.",
      );
    } finally {
      setLifecycleBusy(false);
    }
  };

  const handleDeleteSpace = async () => {
    setLifecycleBusy(true);
    try {
      await apiFetch(`/api/v1/spaces/${encodeURIComponent(space.id)}`, {
        method: "DELETE",
        body: { expected_version: spaceVersion },
      });
      toast.success(
        isEn
          ? "Trip moved to trash (30-day recovery window)."
          : "Đã xóa mềm chuyến đi (giữ 30 ngày khôi phục).",
      );
      router.push("/spaces");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Google re-authentication within the last 5 minutes is required to delete a space."
            : "Cần xác thực lại với Google trong 5 phút gần nhất để xóa space.",
      );
      setLifecycleBusy(false);
    }
  };

  const extrasSummary = [
    timezone,
    coverAttachmentId ? (isEn ? "Cover set" : "Có ảnh bìa") : null,
    description.trim() ? (isEn ? "Notes set" : "Có ghi chú") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const sheetsOneWayDisclosure = isEn
    ? "One-way export from Voyara to Google Sheets. Editing cells in Sheets will not modify your Voyara ledger."
    : initialSheetsStatus?.disclosures.one_way_only;

  const sheetsAclDisclosure = isEn
    ? "Spreadsheet sharing permissions are managed by Google Drive. Anyone with access to the sheet can view exported rows."
    : initialSheetsStatus?.disclosures.external_acl;

  return (
    <Tabs
      value={activeTab}
      onValueChange={setActiveTab}
      className="flex min-w-0 flex-col gap-4"
    >
      <TabsList
        aria-label={tSet("title")}
        className="liquid-card no-scrollbar flex h-auto w-full items-center justify-start gap-1 overflow-x-auto rounded-full p-1 sm:w-fit"
      >
        <TabsTrigger
          value="general"
          aria-label={tSet("tabGeneral")}
          className="min-h-10 shrink-0 whitespace-nowrap gap-1.5 rounded-full px-3.5 text-sm data-[state=active]:liquid-pill"
        >
          <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
          <span>{tSet("tabGeneral")}</span>
        </TabsTrigger>
        <TabsTrigger
          value="members"
          aria-label={`${tSet("tabMembers")} (${space.members.length})`}
          className="min-h-10 shrink-0 whitespace-nowrap gap-1.5 rounded-full px-3.5 text-sm data-[state=active]:liquid-pill"
        >
          <UsersRound className="size-4 shrink-0" aria-hidden="true" />
          <span>
            {tSet("tabMembers")} ({space.members.length})
          </span>
        </TabsTrigger>
        {isOwner && (
          <>
            <TabsTrigger
              value="ai"
              aria-label={tSet("tabAi")}
              className="min-h-10 shrink-0 whitespace-nowrap gap-1.5 rounded-full px-3.5 text-sm data-[state=active]:liquid-pill"
            >
              <Sparkles className="size-4 shrink-0" aria-hidden="true" />
              <span>{tSet("tabAi")}</span>
            </TabsTrigger>
            <TabsTrigger
              value="integrations"
              aria-label={tSet("tabIntegrations")}
              className="min-h-10 shrink-0 whitespace-nowrap gap-1.5 rounded-full px-3.5 text-sm data-[state=active]:liquid-pill"
            >
              <FileSpreadsheet className="size-4 shrink-0" aria-hidden="true" />
              <span>{tSet("tabIntegrations")}</span>
            </TabsTrigger>
          </>
        )}
      </TabsList>

      {/* General & Currencies Tab */}
      <TabsContent className="mt-0 min-w-0" value="general">
        <Card className="liquid-card border-border bg-card shadow-none">
          {!isOwner && (
            <CardHeader className="pb-2">
              <CardDescription>
                {isEn
                  ? "Member view — only the Trip Owner can modify settings."
                  : "Chế độ thành viên — chỉ Chủ sở hữu mới chỉnh sửa được."}
              </CardDescription>
            </CardHeader>
          )}
          <CardContent className={isOwner ? "pt-5" : "pt-2"}>
            <form
              onSubmit={(e) => void handleSaveGeneral(e)}
              className="flex flex-col gap-5"
            >
              <div className="flex flex-col gap-2">
                <Label htmlFor="set-space-name">
                  {isEn ? "Trip name" : "Tên chuyến đi"}
                </Label>
                <Input
                  id="set-space-name"
                  disabled={!isOwner || space.status === "archived"}
                  value={name}
                  required
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                  className="min-h-11 text-base"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="set-start">
                    {isEn ? "Start date" : "Ngày đi"}
                  </Label>
                  <Input
                    id="set-start"
                    type="date"
                    disabled={!isOwner || space.status === "archived"}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="min-h-11 text-base"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="set-end">
                    {isEn ? "End date" : "Ngày về"}
                  </Label>
                  <Input
                    id="set-end"
                    type="date"
                    disabled={!isOwner || space.status === "archived"}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="min-h-11 text-base"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                {homeFrozen && (
                  <Badge variant="outline" className="w-fit gap-1">
                    <Lock className="size-3" aria-hidden="true" />
                    {isEn
                      ? "Locked after first expense"
                      : "Đã cố định sau khoản chi đầu tiên"}
                  </Badge>
                )}
                <CurrencyCombobox
                  id="set-home-currency"
                  label={isEn ? "Home currency" : "Tiền tệ ở nhà"}
                  value={homeCurrency}
                  disabled={
                    !isOwner || homeFrozen || space.status === "archived"
                  }
                  onChange={(code) => {
                    setHomeCurrency(code);
                    setBudgetRaw("");
                    setBudgetMinor(null);
                  }}
                />
              </div>

              <CurrencyCombobox
                id="set-trip-currency"
                label={isEn ? "Default trip currency" : "Ngoại tệ mặc định"}
                value={defaultTripCurrency}
                disabled={!isOwner || space.status === "archived"}
                onChange={setDefaultTripCurrency}
              />

              <MoneyInput
                id="set-budget"
                label={
                  isEn
                    ? `Planned budget (${homeCurrency})`
                    : `Ngân sách dự kiến (${homeCurrency})`
                }
                currencyCode={homeCurrency}
                disabled={!isOwner || space.status === "archived"}
                value={budgetRaw}
                validateEmptyOnBlur={false}
                onChange={(raw, minor) => {
                  setBudgetRaw(raw);
                  setBudgetMinor(minor);
                }}
              />

              <OptionalFields
                title={
                  isEn
                    ? "Timezone, cover & notes"
                    : "Múi giờ, ảnh bìa & ghi chú"
                }
                summary={extrasSummary}
              >
                <TimezonePicker
                  id="set-timezone"
                  value={timezone}
                  onChange={setTimezone}
                  date={startDate}
                  disabled={!isOwner || space.status === "archived"}
                />
                <div className="flex flex-col gap-2">
                  <Label htmlFor="set-description">
                    {isEn ? "Trip notes" : "Ghi chú chuyến đi"}
                  </Label>
                  <Textarea
                    id="set-description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={2000}
                    disabled={!isOwner || space.status === "archived"}
                    className="min-h-24 text-base"
                    placeholder={
                      isEn
                        ? "Itinerary highlights or shared reminders…"
                        : "Lịch trình hoặc lưu ý cho cả nhóm…"
                    }
                  />
                </div>
                <ImageCaptureField
                  spaceId={space.id}
                  purpose="space_cover"
                  attachmentId={coverAttachmentId}
                  onChange={setCoverAttachmentId}
                  disabled={!isOwner || space.status === "archived"}
                />
              </OptionalFields>

              {generalError && (
                <Alert variant="destructive">
                  <AlertTitle>
                    {isEn ? "Could not save" : "Chưa thể lưu"}
                  </AlertTitle>
                  <AlertDescription>{generalError}</AlertDescription>
                </Alert>
              )}

              {generalConflict && (
                <Alert>
                  <AlertTitle>
                    {isEn
                      ? `Newer version: v${generalConflict.version}`
                      : `Phiên bản mới: v${generalConflict.version}`}
                  </AlertTitle>
                  <AlertDescription className="flex flex-col gap-3">
                    {isEn
                      ? `Server trip name: ${generalConflict.name}.`
                      : `Tên trên máy chủ: ${generalConflict.name}.`}
                    <Button
                      type="button"
                      variant="outline"
                      disabled={savingGeneral}
                      onClick={() =>
                        void handleSaveGeneral(
                          undefined,
                          generalConflict.version,
                        )
                      }
                      className="min-h-11 w-fit rounded-full"
                    >
                      {isEn
                        ? `Apply my changes on v${generalConflict.version}`
                        : `Áp dụng bản của tôi lên v${generalConflict.version}`}
                    </Button>
                  </AlertDescription>
                </Alert>
              )}

              {isOwner && space.status === "active" && (
                <Button
                  type="submit"
                  disabled={savingGeneral}
                  className="h-12 w-full rounded-full px-6 sm:w-fit"
                >
                  {savingGeneral
                    ? isEn
                      ? "Saving…"
                      : "Đang lưu..."
                    : isEn
                      ? "Save changes"
                      : "Lưu thay đổi"}
                </Button>
              )}
            </form>
          </CardContent>
        </Card>
      </TabsContent>

      {/* Members & Sharing Tab */}
      <TabsContent className="mt-0 min-w-0" value="members">
        <Card className="liquid-card border-border bg-card shadow-none">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-semibold">
                {isEn
                  ? `Members (${space.members.length}/20)`
                  : `Thành viên (${space.members.length}/20)`}
              </CardTitle>
            </div>
            {isOwner && space.status === "active" && (
              <ShareSpaceSheet spaceId={space.id} spaceName={space.name} />
            )}
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
              {space.members.map((m) => (
                <div
                  key={m.user_id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">
                      {m.display_name}{" "}
                      {m.user_id === actorUserId && (isEn ? "(You)" : "(Bạn)")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(m.joined_at).toLocaleDateString(dateLocale)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <Badge
                      variant={m.role === "owner" ? "default" : "secondary"}
                    >
                      {m.role === "owner"
                        ? isEn
                          ? "Owner"
                          : "Chủ sở hữu"
                        : m.role === "editor"
                          ? isEn
                            ? "Editor"
                            : "Chỉnh sửa"
                          : isEn
                            ? "Viewer"
                            : "Chỉ xem"}
                    </Badge>

                    {isOwner && m.user_id !== actorUserId && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={
                          isEn
                            ? `Remove ${m.display_name}`
                            : `Gỡ ${m.display_name}`
                        }
                        onClick={() => void handleRemoveMember(m.user_id)}
                        className="size-11 rounded-full text-destructive"
                      >
                        <UserMinus className="size-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {!isOwner && (
              <div className="pt-1">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={lifecycleBusy}
                  onClick={() => void handleLeaveSpace()}
                  className="min-h-11 gap-2 rounded-full"
                >
                  <LogOut className="size-4" aria-hidden="true" />
                  <span>{isEn ? "Leave trip" : "Rời khỏi chuyến đi"}</span>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      {/* Owner AI Settings Tab */}
      {isOwner && initialAiSettings && (
        <TabsContent className="mt-0 min-w-0" value="ai">
          <Card className="liquid-card border-border bg-card shadow-none">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base font-semibold">
                  {isEn ? "AI Copilot" : "Trợ lý AI"}
                </CardTitle>
                {initialAiSettings.key_present && (
                  <Badge className="gap-1 bg-success text-success-foreground">
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    {isEn ? "Vault key stored" : "Đã lưu khóa Vault"}
                  </Badge>
                )}
              </div>
              <CardDescription>
                {isEn
                  ? "API keys are encrypted in server Vault and never returned to the browser."
                  : "Khóa API được mã hóa trong Vault máy chủ và không trả lại trình duyệt."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-4 rounded-2xl border border-border px-4 py-3">
                <div className="min-w-0">
                  <Label
                    htmlFor="ai-auto-execute"
                    className="text-sm font-medium"
                  >
                    {isEn ? "Auto-execute requests" : "Tự thực hiện yêu cầu"}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {isEn
                      ? "Commit directly when complete; turn off to review drafts first."
                      : "Tự lưu khi đủ thông tin; tắt để xác nhận bản nháp trước."}
                  </p>
                </div>
                <Switch
                  id="ai-auto-execute"
                  checked={autoExecute}
                  disabled={autoBusy || space.status !== "active"}
                  onCheckedChange={async (enabled) => {
                    setAutoBusy(true);
                    try {
                      await apiFetch(
                        `/api/v1/spaces/${encodeURIComponent(space.id)}/ai/auto-execute`,
                        { method: "PUT", body: { enabled } },
                      );
                      setAutoExecute(enabled);
                      toast.success(
                        isEn
                          ? "Updated copilot mode."
                          : "Đã cập nhật chế độ trợ lý.",
                      );
                      router.refresh();
                    } catch (error) {
                      toast.error(
                        error instanceof Error
                          ? error.message
                          : isEn
                            ? "Could not update copilot mode."
                            : "Không thể cập nhật chế độ trợ lý.",
                      );
                    } finally {
                      setAutoBusy(false);
                    }
                  }}
                />
              </div>

              <OptionalFields
                title={
                  isEn ? "Daily usage limits" : "Giới hạn lượt dùng mỗi ngày"
                }
                summary={
                  quotaEnabled
                    ? isEn
                      ? `${quotaTurns} turns · ${quotaTokens} tokens`
                      : `${quotaTurns} lượt · ${quotaTokens} token`
                    : isEn
                      ? "Unlimited"
                      : "Không giới hạn"
                }
                defaultOpen={quotaEnabled}
              >
                <div className="flex items-center justify-between gap-4">
                  <Label htmlFor="ai-quota" className="text-sm font-medium">
                    {isEn
                      ? "Enable daily limits for this trip"
                      : "Bật giới hạn cho chuyến đi"}
                  </Label>
                  <Switch
                    id="ai-quota"
                    checked={quotaEnabled}
                    onCheckedChange={setQuotaEnabled}
                    disabled={quotaBusy || space.status !== "active"}
                  />
                </div>
                {quotaEnabled && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="quota-turns">
                        {isEn ? "Turns / day" : "Lượt / ngày"}
                      </Label>
                      <Input
                        id="quota-turns"
                        type="number"
                        min={1}
                        max={100}
                        value={quotaTurns}
                        onChange={(e) => setQuotaTurns(e.target.value)}
                        className="min-h-11 text-base"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="quota-tokens">
                        {isEn ? "Tokens / day" : "Token / ngày"}
                      </Label>
                      <Input
                        id="quota-tokens"
                        type="number"
                        min={4000}
                        max={5000000}
                        value={quotaTokens}
                        onChange={(e) => setQuotaTokens(e.target.value)}
                        className="min-h-11 text-base"
                      />
                    </div>
                  </div>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={quotaBusy || space.status !== "active"}
                  onClick={async () => {
                    setQuotaBusy(true);
                    try {
                      await apiFetch(
                        `/api/v1/spaces/${encodeURIComponent(space.id)}/ai/quota`,
                        {
                          method: "PUT",
                          body: {
                            enabled: quotaEnabled,
                            daily_turn_limit: Number(quotaTurns),
                            daily_tokens: Number(quotaTokens),
                          },
                        },
                      );
                      toast.success(
                        isEn ? "Saved AI quota." : "Đã lưu hạn mức AI.",
                      );
                      router.refresh();
                    } catch (error) {
                      toast.error(
                        error instanceof Error
                          ? error.message
                          : isEn
                            ? "Could not save AI quota."
                            : "Không lưu được hạn mức AI.",
                      );
                    } finally {
                      setQuotaBusy(false);
                    }
                  }}
                  className="min-h-11 w-fit rounded-full"
                >
                  {isEn ? "Save limits" : "Lưu hạn mức"}
                </Button>
              </OptionalFields>

              {!isRecentReauth && (
                <Alert className="bg-info text-info-foreground">
                  <ShieldCheck className="size-4" />
                  <AlertTitle>
                    {isEn
                      ? "Recent Google verification required (last 5 min)"
                      : "Cần xác thực Google trong 5 phút gần nhất"}
                  </AlertTitle>
                  <AlertDescription className="mt-2 flex flex-col gap-2">
                    <span>
                      {isEn
                        ? "Re-verify your Google session before changing AI provider keys."
                        : "Xác thực lại trước khi đổi cấu hình hoặc khóa API."}
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => void handleTriggerReauth()}
                      className="min-h-11 w-fit gap-1.5 rounded-full"
                    >
                      <RefreshCw className="size-4" aria-hidden="true" />
                      <span>
                        {isEn
                          ? "Re-authenticate with Google"
                          : "Xác thực lại với Google"}
                      </span>
                    </Button>
                  </AlertDescription>
                </Alert>
              )}

              <div className="flex flex-col gap-2">
                <Label htmlFor="ai-mode-select">
                  {isEn ? "AI mode" : "Chế độ AI"}
                </Label>
                <Select
                  value={aiMode}
                  onValueChange={(v) =>
                    setAiMode(v as "inherit" | "custom" | "disabled")
                  }
                >
                  <SelectTrigger
                    id="ai-mode-select"
                    className="min-h-11 text-base"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="inherit">
                      {isEn ? "Platform default" : "Mặc định"} (
                      {initialAiSettings.platform_default_enabled
                        ? isEn
                          ? "Free · 5s/turn"
                          : "Free · 5s/lượt"
                        : isEn
                          ? "Disabled on server"
                          : "Đang tắt trên server"}
                      )
                    </SelectItem>
                    <SelectItem value="custom">
                      {isEn
                        ? "Custom provider (Vault BYOK)"
                        : "Provider riêng (Vault BYOK)"}
                    </SelectItem>
                    <SelectItem value="disabled">
                      {isEn ? "Disable AI Copilot" : "Tắt Trợ lý AI"}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {!!initialAiSettings.profiles?.length && (
                <div className="divide-y divide-border rounded-2xl border border-border">
                  {initialAiSettings.profiles.map((profile) => (
                    <div
                      key={profile.id}
                      className="flex min-w-0 items-center gap-2 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-medium">
                          {profile.label}
                          {initialAiSettings.mode === "custom" &&
                          initialAiSettings.active_profile_id === profile.id
                            ? " ✓"
                            : ""}
                        </p>
                        <p className="break-all text-xs text-muted-foreground">
                          {profile.model_id}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={aiBusy || !isRecentReauth}
                        onClick={async () => {
                          setAiBusy(true);
                          try {
                            await apiFetch(
                              `/api/v1/spaces/${space.id}/ai/providers`,
                              {
                                method: "POST",
                                body: {
                                  action: "activate",
                                  profile_id: profile.id,
                                  expected_version: initialAiSettings.version,
                                  allow_editors: allowEditors,
                                },
                              },
                            );
                            setAiMode("custom");
                            setShowProviderForm(false);
                            router.refresh();
                          } catch (e) {
                            toast.error(
                              e instanceof Error ? e.message : "Failed",
                            );
                          } finally {
                            setAiBusy(false);
                          }
                        }}
                      >
                        {isEn ? "Use" : "Dùng"}
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={aiBusy || !isRecentReauth}
                            aria-label={`${isEn ? "Delete" : "Xóa"} ${profile.label}`}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>
                              {isEn ? "Delete provider?" : "Xóa provider?"}
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                              {isEn
                                ? "The stored key will be removed. If active, AI will switch to the platform default."
                                : "Khóa đã lưu sẽ bị xóa. Nếu đang dùng provider này, AI sẽ chuyển về mặc định."}
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>
                              {isEn ? "Cancel" : "Hủy"}
                            </AlertDialogCancel>
                            <AlertDialogAction
                              onClick={async () => {
                                setAiBusy(true);
                                try {
                                  await apiFetch(
                                    `/api/v1/spaces/${space.id}/ai/providers`,
                                    {
                                      method: "POST",
                                      body: {
                                        action: "delete",
                                        profile_id: profile.id,
                                        expected_version:
                                          initialAiSettings.version,
                                        allow_editors: allowEditors,
                                      },
                                    },
                                  );
                                  if (
                                    initialAiSettings.active_profile_id ===
                                    profile.id
                                  ) {
                                    setAiMode("inherit");
                                    setAiBaseUrl(
                                      initialAiSettings.approved_providers[0]
                                        ?.base_url ?? "",
                                    );
                                    setSelectedModel("");
                                    setAvailableModels([]);
                                    setAiProviderName("");
                                    setShowProviderForm(false);
                                  }
                                  router.refresh();
                                } catch (e) {
                                  toast.error(
                                    e instanceof Error ? e.message : "Failed",
                                  );
                                } finally {
                                  setAiBusy(false);
                                }
                              }}
                            >
                              {isEn ? "Delete" : "Xóa"}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  ))}
                </div>
              )}
              {aiMode === "custom" && !!initialAiSettings.profiles?.length && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setShowProviderForm((v) => !v);
                    setAiApiKey("");
                    setProofId(null);
                    setAiProviderName("");
                  }}
                  className="w-fit gap-2"
                >
                  <Plus className="size-4" />
                  {showProviderForm
                    ? isEn
                      ? "Close"
                      : "Đóng"
                    : isEn
                      ? "Add provider"
                      : "Thêm provider"}
                </Button>
              )}
              {aiMode === "custom" &&
                (showProviderForm || !initialAiSettings.profiles?.length) && (
                  <div className="flex flex-col gap-4 rounded-2xl border border-border bg-muted/40 p-4">
                    <div className="space-y-2">
                      <Label htmlFor="ai-provider-name">
                        {isEn ? "Provider name" : "Tên provider"}
                      </Label>
                      <Input
                        id="ai-provider-name"
                        value={aiProviderName}
                        maxLength={64}
                        onChange={(e) => setAiProviderName(e.target.value)}
                        placeholder="My AI"
                      />
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="ai-base-url">Provider Endpoint</Label>
                      <Input
                        id="ai-base-url"
                        type="url"
                        autoComplete="off"
                        placeholder="https://api.example.com/v1"
                        value={aiBaseUrl}
                        onChange={(e) => {
                          setAiBaseUrl(e.target.value);
                          setProofId(null);
                          setAvailableModels([]);
                          setSelectedModel("");
                        }}
                      />
                    </div>

                    <div className="flex flex-col gap-2">
                      <Label htmlFor="ai-api-key">
                        {isEn ? "API Key (write-only)" : "API Key (chỉ ghi)"}
                      </Label>
                      <Input
                        id="ai-api-key"
                        type="password"
                        autoComplete="new-password"
                        value={aiApiKey}
                        onChange={(e) => {
                          setAiApiKey(e.target.value);
                          setProofId(null);
                        }}
                        placeholder="sk-..."
                        className="min-h-11 text-base"
                      />
                    </div>

                    {availableModels.length > 0 && (
                      <AiModelPicker
                        value={selectedModel}
                        models={availableModels}
                        onChange={(v) => {
                          setSelectedModel(v);
                          setProofId(null);
                        }}
                        disabled={aiBusy}
                        isEn={isEn}
                      />
                    )}

                    <Button
                      type="button"
                      variant="secondary"
                      disabled={aiBusy || !aiApiKey.trim()}
                      onClick={() => void handleTestAiProvider()}
                      className="min-h-11 w-fit gap-2 rounded-full"
                    >
                      {aiBusy ? (
                        <Loader2
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Sparkles className="size-4" aria-hidden="true" />
                      )}
                      <span>
                        {isEn ? "Test & load models" : "Kiểm tra & tải models"}
                      </span>
                    </Button>
                  </div>
                )}

              <div className="flex items-center justify-between gap-4 rounded-2xl border border-border px-4 py-3">
                <div className="min-w-0">
                  <Label
                    htmlFor="allow-editors-switch"
                    className="text-sm font-medium"
                  >
                    {isEn
                      ? "Allow Editors to use AI"
                      : "Cho phép Editor dùng AI"}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {isEn
                      ? "Conversations stay private per member."
                      : "Hội thoại vẫn riêng tư theo từng thành viên."}
                  </p>
                </div>
                <Switch
                  id="allow-editors-switch"
                  checked={allowEditors}
                  onCheckedChange={setAllowEditors}
                />
              </div>

              <Button
                type="button"
                disabled={aiBusy}
                onClick={() => void handleSaveAiSettings()}
                className="h-12 w-full rounded-full px-6 sm:w-fit"
              >
                {isEn ? "Save AI settings" : "Lưu cấu hình AI"}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      )}

      {/* Owner Google Sheets & Lifecycle Tab */}
      {isOwner && initialSheetsStatus && (
        <TabsContent
          value="integrations"
          className="mt-0 flex min-w-0 flex-col gap-4"
        >
          <Card className="liquid-card border-border bg-card shadow-none">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base font-semibold">
                  <FileSpreadsheet
                    className="size-4 text-primary"
                    aria-hidden="true"
                  />
                  <span>
                    {isEn
                      ? "Google Sheets (one-way)"
                      : "Google Sheets (1 chiều)"}
                  </span>
                </CardTitle>
                <Badge
                  variant={
                    initialSheetsStatus.feature_enabled ? "default" : "outline"
                  }
                >
                  {initialSheetsStatus.feature_enabled
                    ? isEn
                      ? "Ready"
                      : "Sẵn sàng"
                    : isEn
                      ? "Disabled"
                      : "Đang tắt"}
                </Badge>
              </div>
              <CardDescription>{sheetsOneWayDisclosure}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 text-sm">
              <p className="rounded-2xl bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">
                {sheetsAclDisclosure}
              </p>
              {!isRecentReauth && initialSheetsStatus.feature_enabled && (
                <Alert>
                  <AlertTitle>
                    {isEn
                      ? "Recent Google verification required (last 5 min)"
                      : "Cần xác thực Google trong 5 phút gần nhất"}
                  </AlertTitle>
                  <AlertDescription className="mt-1.5 flex flex-col items-start gap-2.5">
                    <span>
                      {isEn
                        ? "Re-authenticate before connecting or disconnecting Google Sheets."
                        : "Xác thực lại để kết nối hoặc ngắt Google Sheets."}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void handleTriggerReauth()}
                      className="min-h-11 rounded-full"
                    >
                      {isEn
                        ? "Re-authenticate with Google"
                        : "Xác thực lại với Google"}
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
              {sheetsError && (
                <Alert variant="destructive">
                  <AlertDescription>{sheetsError}</AlertDescription>
                </Alert>
              )}

              {!initialSheetsStatus.feature_enabled ? (
                <p className="text-sm text-muted-foreground">
                  {isEn
                    ? "Google Sheets sync is not enabled on this deployment. You can export CSV from Statistics anytime."
                    : "Google Sheets chưa bật trên môi trường này. Bạn có thể xuất CSV tại mục Thống kê."}
                </p>
              ) : initialSheetsStatus.connection &&
                initialSheetsStatus.connection.state !== "disconnected" ? (
                <div className="flex flex-col gap-3 rounded-2xl border border-border p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold">
                      {initialSheetsStatus.connection.spreadsheet_title ??
                        (isEn ? "Google authorized" : "Đã ủy quyền Google")}
                    </span>
                    <Badge variant="secondary">
                      {initialSheetsStatus.connection.state}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {isEn ? "Pending sync:" : "Đang chờ đồng bộ:"}{" "}
                    {initialSheetsStatus.connection.pending_count}
                    {initialSheetsStatus.connection.last_synced_at
                      ? ` · ${isEn ? "Last synced:" : "Lần cuối:"} ${new Date(
                          initialSheetsStatus.connection.last_synced_at,
                        ).toLocaleString(dateLocale)}`
                      : ""}
                  </p>
                  {initialSheetsStatus.connection.spreadsheet_url && (
                    <a
                      href={initialSheetsStatus.connection.spreadsheet_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-medium text-primary underline underline-offset-4"
                    >
                      {isEn ? "Open in Google Sheets" : "Mở trên Google Sheets"}
                    </a>
                  )}
                  {!initialSheetsStatus.connection.spreadsheet_id && (
                    <div className="flex flex-col gap-3">
                      <Label htmlFor="sheets-title">
                        {isEn ? "New spreadsheet title" : "Tên bảng tính mới"}
                      </Label>
                      <Input
                        id="sheets-title"
                        value={sheetTitle}
                        onChange={(e) => setSheetTitle(e.target.value)}
                        maxLength={180}
                        className="min-h-11 text-base"
                      />
                      <Button
                        type="button"
                        disabled={
                          sheetsBusy ||
                          !isRecentReauth ||
                          space.status !== "active"
                        }
                        onClick={() =>
                          void sheetAction("PUT", "/destination", {
                            mode: "create_new",
                            spreadsheet_title: sheetTitle,
                          })
                        }
                        className="min-h-11 w-fit rounded-full"
                      >
                        {isEn
                          ? "Create spreadsheet & sync"
                          : "Tạo bảng tính & đồng bộ"}
                      </Button>
                    </div>
                  )}
                  {!initialSheetsStatus.connection.spreadsheet_id &&
                    initialSheetsStatus.picker_configured && (
                      <GoogleSheetsPicker
                        spaceId={space.id}
                        disabled={
                          sheetsBusy ||
                          !isRecentReauth ||
                          space.status !== "active"
                        }
                        onSelected={(file) =>
                          sheetAction("PUT", "/destination", {
                            mode: "select_existing",
                            spreadsheet_id: file.id,
                            spreadsheet_title: file.name,
                          })
                        }
                      />
                    )}
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="sheets-notes">
                      {isEn
                        ? "Include expense notes"
                        : "Xuất cả ghi chú khoản chi"}
                    </Label>
                    <Switch
                      id="sheets-notes"
                      checked={initialSheetsStatus.connection.include_notes}
                      disabled={sheetsBusy || !isRecentReauth}
                      onCheckedChange={(value) =>
                        void sheetAction("PATCH", "/settings", {
                          include_notes: value,
                          expected_version:
                            initialSheetsStatus.connection!.version,
                        })
                      }
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        sheetsBusy ||
                        !initialSheetsStatus.connection.spreadsheet_id ||
                        space.status !== "active"
                      }
                      onClick={() => void sheetAction("POST", "/resync")}
                      className="min-h-11 rounded-full"
                    >
                      {isEn ? "Resync" : "Đồng bộ lại"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => router.refresh()}
                      className="min-h-11 rounded-full"
                    >
                      {isEn ? "Refresh" : "Làm mới"}
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={sheetsBusy || !isRecentReauth}
                          className="min-h-11 rounded-full"
                        >
                          {isEn ? "Disconnect" : "Ngắt kết nối"}
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>
                            {isEn
                              ? "Disconnect Google Sheets?"
                              : "Ngắt Google Sheets?"}
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            {isEn
                              ? "Stops syncing and deletes Voyara’s refresh credential. Exported spreadsheets remain in your Google Drive."
                              : "Dừng đồng bộ và xóa refresh credential của Voyara. Bảng tính đã xuất vẫn ở Google Drive của bạn."}
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel className="min-h-11 rounded-full">
                            {isEn ? "Cancel" : "Hủy"}
                          </AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => void sheetAction("DELETE", "")}
                            className="min-h-11 rounded-full"
                          >
                            {isEn ? "Disconnect" : "Ngắt kết nối"}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              ) : (
                <Button
                  type="button"
                  onClick={async () => {
                    try {
                      const out = await apiFetch<{ authorize_url: string }>(
                        `/api/v1/spaces/${encodeURIComponent(space.id)}/integrations/google-sheets/authorize`,
                        { method: "POST", body: { intent: "connect" } },
                      );
                      window.location.assign(out.authorize_url);
                    } catch (err) {
                      toast.error(
                        err instanceof Error
                          ? err.message
                          : isEn
                            ? "Could not start Google Sheets authorization."
                            : "Không thể khởi tạo kết nối Google Sheets.",
                      );
                    }
                  }}
                  className="min-h-11 w-fit rounded-full"
                >
                  {isEn ? "Connect Google Sheets" : "Kết nối Google Sheets"}
                </Button>
              )}
            </CardContent>
          </Card>

          <Card className="liquid-card border-border bg-card shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">
                {isEn ? "Archive & delete trip" : "Lưu trữ & xóa chuyến đi"}
              </CardTitle>
              <CardDescription>
                {isEn
                  ? "Archiving makes the ledger read-only (still counts toward the 10 owned-spaces limit)."
                  : "Lưu trữ chuyển sang chỉ đọc (vẫn tính vào hạn mức 10 chuyến sở hữu)."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={lifecycleBusy}
                onClick={() => void handleArchiveToggle()}
                className="min-h-11 gap-2 rounded-full border-input bg-card"
              >
                <Archive className="size-4" aria-hidden="true" />
                <span>
                  {space.status === "active"
                    ? isEn
                      ? "Archive trip"
                      : "Lưu trữ chuyến đi"
                    : isEn
                      ? "Reopen trip"
                      : "Mở lại chuyến đi"}
                </span>
              </Button>

              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={lifecycleBusy}
                    className="min-h-11 gap-2 rounded-full"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    <span>
                      {isEn ? "Soft-delete trip" : "Xóa mềm chuyến đi"}
                    </span>
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      {isEn
                        ? `Delete trip ${space.name}?`
                        : `Xóa chuyến đi ${space.name}?`}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      {isEn
                        ? "Hides the trip immediately, revokes invite links, scrubs AI keys, and disconnects Google Sheets. Recoverable for 30 days if you have an available owner slot."
                        : "Chuyến đi sẽ bị ẩn ngay, thu hồi liên kết mời, xóa khóa AI và ngắt Google Sheets. Có 30 ngày khôi phục nếu còn suất sở hữu."}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="min-h-11 rounded-full">
                      {isEn ? "Cancel" : "Hủy"}
                    </AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => void handleDeleteSpace()}
                      className="min-h-11 rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      {isEn ? "Confirm delete" : "Xác nhận xóa"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </CardContent>
          </Card>
        </TabsContent>
      )}
    </Tabs>
  );
}
