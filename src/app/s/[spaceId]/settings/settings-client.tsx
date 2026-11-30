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
  ChevronDown,
  ImagePlus,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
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
import { GoogleSheetsPicker } from "@/components/shared/google-sheets-picker";
import { CurrencyCombobox } from "@/components/shared/currency-combobox";
import { TimezonePicker } from "@/components/shared/timezone-picker";
import { MoneyInput } from "@/components/shared/money-input";
import { ShareSpaceSheet } from "@/components/shared/share-space-sheet";
import { ImageCaptureField } from "@/components/shared/image-capture-field";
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
  const [activeTab, setActiveTab] = React.useState(() => {
    const tab = searchParams.get("tab");
    return tab && ["general", "members", "ai", "integrations"].includes(tab) ? tab : "general";
  });
  const isOwner = space.role === "owner";
  const homeFrozen = Boolean(space.ledger_started_at);

  // General form state
  const [name, setName] = React.useState(space.name);
  const [description, setDescription] = React.useState(space.description ?? "");
  const [coverAttachmentId, setCoverAttachmentId] = React.useState(space.cover_attachment_id);
  const [spaceVersion, setSpaceVersion] = React.useState(space.version);
  const [generalError, setGeneralError] = React.useState<string | null>(null);
  const [generalConflict, setGeneralConflict] = React.useState<{ version: number; name: string } | null>(null);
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
  const [autoExecute, setAutoExecute] = React.useState(initialAiSettings?.auto_execute ?? false);
  const [autoBusy, setAutoBusy] = React.useState(false);
  const [quotaEnabled, setQuotaEnabled] = React.useState(initialAiSettings?.quota_enabled ?? false);
  const [quotaTurns, setQuotaTurns] = React.useState(String(initialAiSettings?.daily_turn_limit ?? 100));
  const [quotaTokens, setQuotaTokens] = React.useState(String(initialAiSettings?.quota_daily_tokens ?? 100000));
  const [quotaBusy, setQuotaBusy] = React.useState(false);
  const [aiBusy, setAiBusy] = React.useState(false);

  const [lifecycleBusy, setLifecycleBusy] = React.useState(false);
  const [sheetsBusy, setSheetsBusy] = React.useState(false);
  const [sheetTitle, setSheetTitle] = React.useState(`Voyara · ${space.name}`);
  const [sheetsError, setSheetsError] = React.useState<string | null>(null);

  const sheetAction = async (method: "POST" | "PUT" | "PATCH" | "DELETE", suffix: string, body?: unknown) => {
    setSheetsBusy(true); setSheetsError(null);
    try {
      await apiFetch(`/api/v1/spaces/${encodeURIComponent(space.id)}/integrations/google-sheets${suffix}`, { method, body });
      toast.success("Đã cập nhật kết nối Google Sheets."); router.refresh();
    } catch (error) { setSheetsError(error instanceof Error ? error.message : "Không thể cập nhật Google Sheets."); }
    finally { setSheetsBusy(false); }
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

  const handleSaveGeneral = async (e?: React.FormEvent, overrideVersion?: number) => {
    e?.preventDefault();
    if (!name.trim() || name.trim().length > 80 || !startDate || !endDate || endDate < startDate) {
      setGeneralError("Kiểm tra tên chuyến đi (1–80 ký tự) và ngày kết thúc không trước ngày bắt đầu."); return;
    }
    if (budgetRaw.trim() && budgetMinor === null) { setGeneralError("Ngân sách không hợp lệ. Hãy sửa số tiền trước khi lưu."); return; }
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
      const updated = await apiFetch<{ space: { version: number } }>(`/api/v1/spaces/${encodeURIComponent(space.id)}`, {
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
      });
      setSpaceVersion(updated.space.version);
      setGeneralConflict(null);
      toast.success("Đã cập nhật thông tin chuyến đi.");
      router.refresh();
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : "Không thể cập nhật.");
      if (err instanceof ClientApiError && err.code === "VERSION_CONFLICT") {
        try {
          const latest = await apiFetch<{ space: { version: number; name: string } }>(`/api/v1/spaces/${encodeURIComponent(space.id)}`);
          setGeneralConflict(latest.space);
        } catch { /* Keep draft and original failure visible. */ }
      }
      toast.error(err instanceof Error ? err.message : "Không thể cập nhật.");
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
          ? "Đã xác minh kết nối & hỗ trợ tool-calling!"
          : `Đã tải ${res.models.length} model. Hãy chọn 1 model và bấm Kiểm tra lại để nhận chứng thực.`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Kiểm tra kết nối AI thất bại.",
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleSaveAiSettings = async () => {
    if (!initialAiSettings) return;
    setAiBusy(true);
    try {
      if (aiMode === "custom") {
        if (!proofId) {
          toast.error("Vui lòng bấm Kiểm tra & xác minh model trước khi lưu.");
          setAiBusy(false);
          return;
        }
        await apiFetch(
          `/api/v1/spaces/${encodeURIComponent(space.id)}/ai/settings`,
          {
            method: "PUT",
            body: {
              mode: "custom",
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
      toast.success("Đã lưu cấu hình AI an toàn vào Vault.");
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể lưu cấu hình AI.",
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
      toast.success("Đã gỡ thành viên khỏi chuyến đi.");
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể gỡ thành viên.",
      );
    }
  };

  const handleLeaveSpace = async () => {
    setLifecycleBusy(true);
    try {
      await apiFetch(`/api/v1/spaces/${encodeURIComponent(space.id)}/leave`, {
        method: "POST",
      });
      toast.success("Bạn đã rời khỏi chuyến đi.");
      router.push("/spaces");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể rời space.");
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
          ? "Đã chuyển chuyến đi sang Lưu trữ (chỉ đọc)."
          : "Đã mở lại chuyến đi.",
      );
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể cập nhật trạng thái.",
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
      toast.success("Đã xóa mềm chuyến đi (giữ 30 ngày khôi phục).");
      router.push("/spaces");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Cần xác thực lại với Google trong 5 phút gần nhất để xóa space.",
      );
      setLifecycleBusy(false);
    }
  };

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="flex min-w-0 flex-col gap-4 sm:gap-5">
      <TabsList aria-label="Cài đặt chuyến đi" className={`grid h-auto w-full ${isOwner ? "grid-cols-4" : "grid-cols-2"} gap-1 rounded-xl p-1 sm:flex sm:w-fit`}>
        <TabsTrigger value="general" aria-label="Chung và tiền tệ" className="min-h-14 min-w-0 flex-col gap-1 px-1 py-2 text-[11px] leading-4 sm:min-h-11 sm:flex-row sm:gap-2 sm:px-4 sm:text-sm">
          <SlidersHorizontal className="size-5 shrink-0" aria-hidden="true" /><span>Thông tin</span>
        </TabsTrigger>
        <TabsTrigger value="members" aria-label={`Thành viên (${space.members.length})`} className="min-h-14 min-w-0 flex-col gap-1 px-1 py-2 text-[11px] leading-4 sm:min-h-11 sm:flex-row sm:gap-2 sm:px-4 sm:text-sm">
          <UsersRound className="size-5 shrink-0" aria-hidden="true" /><span>Thành viên<span className="hidden sm:inline"> ({space.members.length})</span></span>
        </TabsTrigger>
        {isOwner && <>
          <TabsTrigger value="ai" aria-label="Trợ lý AI" className="min-h-14 min-w-0 flex-col gap-1 px-1 py-2 text-[11px] leading-4 sm:min-h-11 sm:flex-row sm:gap-2 sm:px-4 sm:text-sm">
            <Sparkles className="size-5 shrink-0" aria-hidden="true" /><span>Trợ lý AI</span>
          </TabsTrigger>
          <TabsTrigger value="integrations" aria-label="Kết nối và vòng đời chuyến đi" className="min-h-14 min-w-0 flex-col gap-1 px-1 py-2 text-[11px] leading-4 sm:min-h-11 sm:flex-row sm:gap-2 sm:px-4 sm:text-sm">
            <FileSpreadsheet className="size-5 shrink-0" aria-hidden="true" /><span>Kết nối</span>
          </TabsTrigger>
        </>}
      </TabsList>

      {/* General & Currencies Tab */}
      <TabsContent className="mt-0 min-w-0" value="general">
        <Card className="max-w-2xl border-border bg-card shadow-none">
          <CardHeader>
            <CardTitle>Thông tin chuyến đi</CardTitle>
            <CardDescription>
              {isOwner
                ? "Lịch trình, tiền tệ và ngân sách."
                : "Bạn đang xem ở chế độ thành viên (chỉ Chủ sở hữu mới được đổi cấu hình space)."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => void handleSaveGeneral(e)}
              className="flex flex-col gap-5"
            >
              <div className="flex flex-col gap-2">
                <Label htmlFor="set-space-name">Tên chuyến đi</Label>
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
                  <Label htmlFor="set-start">Ngày bắt đầu</Label>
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
                  <Label htmlFor="set-end">Ngày kết thúc</Label>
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

              <TimezonePicker
                id="set-timezone"
                value={timezone}
                onChange={setTimezone}
                date={startDate}
                disabled={!isOwner || space.status === "archived"}
              />

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">

                  {homeFrozen && (
                    <Badge variant="outline" className="gap-1">
                      <Lock className="size-3" aria-hidden="true" />
                      Đã cố định sau khoản chi đầu tiên
                    </Badge>
                  )}
                </div>
                <CurrencyCombobox
                  id="set-home-currency"
                  label="Tiền tệ ở nhà"
                  value={homeCurrency}
                  disabled={
                    !isOwner || homeFrozen || space.status === "archived"
                  }
                  onChange={(code) => { setHomeCurrency(code); setBudgetRaw(""); setBudgetMinor(null); }}
                />
              </div>

              <CurrencyCombobox
                id="set-trip-currency"
                label="Ngoại tệ mặc định trong chuyến đi"
                value={defaultTripCurrency}
                disabled={!isOwner || space.status === "archived"}
                onChange={setDefaultTripCurrency}
              />

              {generalError && <Alert variant="destructive"><AlertTitle>Chưa thể lưu</AlertTitle><AlertDescription>{generalError} Nội dung bạn nhập vẫn được giữ nguyên.</AlertDescription></Alert>}
              <Collapsible className="rounded-xl border border-border">
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" className="group min-h-12 w-full justify-start gap-2 px-3 text-sm">
                    <ImagePlus className="size-5 text-muted-foreground" aria-hidden="true" />Ảnh bìa & ghi chú
                    <ChevronDown className="ml-auto size-5 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="collapsible-content space-y-4 overflow-hidden px-3 pb-3">
              <div className="flex flex-col gap-2"><Label htmlFor="set-description">Ghi chú chuyến đi</Label>
                <Textarea id="set-description" value={description} onChange={e=>setDescription(e.target.value)} maxLength={2000} disabled={!isOwner || space.status === "archived"} className="min-h-24 text-base" placeholder="Lịch trình, mục tiêu hoặc lưu ý cho cả nhóm…" />
              </div>
              <ImageCaptureField spaceId={space.id} purpose="space_cover" attachmentId={coverAttachmentId} onChange={setCoverAttachmentId} disabled={!isOwner || space.status === "archived"} />

                </CollapsibleContent>
              </Collapsible>

              {generalConflict && <Alert><AlertTitle>Phiên bản mới: v{generalConflict.version}</AlertTitle><AlertDescription className="flex flex-col gap-3">Tên trên máy chủ: {generalConflict.name}. Kiểm tra thay đổi trước khi áp dụng bản của bạn.
                <Button type="button" variant="outline" disabled={savingGeneral} onClick={()=>void handleSaveGeneral(undefined,generalConflict.version)}>Áp dụng bản của tôi lên v{generalConflict.version}</Button>
              </AlertDescription></Alert>}

              <MoneyInput
                id="set-budget"
                label={`Ngân sách dự kiến (${homeCurrency})`}
                currencyCode={homeCurrency}
                disabled={!isOwner || space.status === "archived"}
                value={budgetRaw}
                onChange={(raw, minor) => {
                  setBudgetRaw(raw);
                  setBudgetMinor(minor);
                }}
              />

              {isOwner && space.status === "active" && (
                <Button
                  type="submit"
                  disabled={savingGeneral}
                  className="h-12 w-full px-6 sm:w-fit"
                >
                  {savingGeneral ? "Đang lưu..." : "Lưu thay đổi"}
                </Button>
              )}
            </form>
          </CardContent>
        </Card>
      </TabsContent>

      {/* Members & Sharing Tab */}
      <TabsContent className="mt-0 min-w-0" value="members">
        <Card className="max-w-2xl border-border bg-card shadow-none">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Thành viên chuyến đi</CardTitle>
              <CardDescription>
                Tối đa 20 thành viên và lời mời đang chờ trên mỗi space.
              </CardDescription>
            </div>
            {isOwner && space.status === "active" && (
              <ShareSpaceSheet spaceId={space.id} spaceName={space.name} />
            )}
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-2.5">
              {space.members.map((m) => (
                <div
                  key={m.user_id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border p-3.5"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="font-semibold text-foreground">
                      {m.display_name} {m.user_id === actorUserId && "(Bạn)"}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Tham gia:{" "}
                      {new Date(m.joined_at).toLocaleDateString("vi-VN")}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge
                      variant={m.role === "owner" ? "default" : "secondary"}
                    >
                      {m.role === "owner"
                        ? "Chủ sở hữu"
                        : m.role === "editor"
                          ? "Chỉnh sửa"
                          : "Chỉ xem"}
                    </Badge>

                    {isOwner && m.user_id !== actorUserId && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Gỡ ${m.display_name}`}
                        onClick={() => void handleRemoveMember(m.user_id)}
                        className="size-11 text-destructive"
                      >
                        <UserMinus className="size-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {!isOwner && (
              <div className="border-t border-border pt-4">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={lifecycleBusy}
                  onClick={() => void handleLeaveSpace()}
                  className="min-h-11 gap-2"
                >
                  <LogOut className="size-4" aria-hidden="true" />
                  <span>Rời khỏi chuyến đi này</span>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      {/* Owner AI Settings Tab */}
      {isOwner && initialAiSettings && (
        <TabsContent className="mt-0 min-w-0" value="ai">
          <Card className="max-w-2xl border-border bg-card shadow-none">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Trợ lý AI &amp; khóa Vault</CardTitle>
                {initialAiSettings.key_present && (
                  <Badge className="gap-1 bg-success text-success-foreground">
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    Đã lưu khóa trong Vault
                  </Badge>
                )}
              </div>
              <CardDescription>
                Khóa API được lưu mã hóa một chiều trong Vault máy chủ và không
                bao giờ trả ngược lại trình duyệt.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <div className="flex items-start justify-between gap-4 rounded-xl border p-4">
                <div className="space-y-1"><Label htmlFor="ai-auto-execute">Tự thực hiện yêu cầu</Label><p className="text-sm text-muted-foreground">Trợ lý tự lưu thay đổi đủ thông tin theo yêu cầu của thành viên có quyền. Nếu tắt, bạn cần xác nhận bản nháp.</p></div>
                <Switch id="ai-auto-execute" checked={autoExecute} disabled={autoBusy || space.status !== "active"} onCheckedChange={async enabled => {
                  setAutoBusy(true);
                  try { await apiFetch(`/api/v1/spaces/${encodeURIComponent(space.id)}/ai/auto-execute`, { method: "PUT", body: { enabled } }); setAutoExecute(enabled); toast.success("Đã cập nhật chế độ trợ lý."); router.refresh(); }
                  catch (error) { toast.error(error instanceof Error ? error.message : "Không thể cập nhật chế độ trợ lý."); }
                  finally { setAutoBusy(false); }
                }} />
              </div>
              <div className="space-y-3 rounded-xl border p-4">
                <div className="flex items-start justify-between gap-4"><div><Label htmlFor="ai-quota">Giới hạn AI mặc định</Label><p className="text-sm text-muted-foreground">Tùy chọn giới hạn mỗi ngày cho chuyến đi; không ảnh hưởng giới hạn của nhà cung cấp.</p></div><Switch id="ai-quota" checked={quotaEnabled} onCheckedChange={setQuotaEnabled} disabled={quotaBusy || space.status !== "active"} /></div>
                {quotaEnabled && <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="quota-turns">Lượt / ngày</Label><Input id="quota-turns" type="number" min={1} max={100} value={quotaTurns} onChange={e=>setQuotaTurns(e.target.value)} /></div><div><Label htmlFor="quota-tokens">Token / ngày</Label><Input id="quota-tokens" type="number" min={4000} max={5000000} value={quotaTokens} onChange={e=>setQuotaTokens(e.target.value)} /></div></div>}
                <Button type="button" variant="outline" disabled={quotaBusy || space.status !== "active"} onClick={async () => { setQuotaBusy(true); try { await apiFetch(`/api/v1/spaces/${encodeURIComponent(space.id)}/ai/quota`, { method: "PUT", body: { enabled: quotaEnabled, daily_turn_limit: Number(quotaTurns), daily_tokens: Number(quotaTokens) } }); toast.success("Đã lưu hạn mức AI."); router.refresh(); } catch (error) { toast.error(error instanceof Error ? error.message : "Không lưu được hạn mức AI."); } finally { setQuotaBusy(false); } }}>Lưu hạn mức</Button>
              </div>
              {!isRecentReauth && (
                <Alert className="bg-info text-info-foreground">
                  <ShieldCheck className="size-4" />
                  <AlertTitle>
                    Cần xác thực lại 5 phút trước khi lưu khóa
                  </AlertTitle>
                  <AlertDescription className="mt-2 flex flex-col gap-2">
                    <span>
                      Để bảo vệ khóa API của bạn, máy chủ yêu cầu xác thực lại
                      với Google trước khi kiểm tra hoặc đổi cài đặt AI.
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => void handleTriggerReauth()}
                      className="min-h-11 w-fit gap-1.5"
                    >
                      <RefreshCw className="size-4" aria-hidden="true" />
                      <span>Xác thực lại với Google</span>
                    </Button>
                  </AlertDescription>
                </Alert>
              )}

              <div className="flex flex-col gap-2">
                <Label htmlFor="ai-mode-select">Chế độ AI của chuyến đi</Label>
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
                      Dùng AI mặc định (
                      {initialAiSettings.platform_default_enabled
                        ? "Free · 5s/lượt"
                        : "Hiện đang tắt trên server"}
                      )
                    </SelectItem>
                    <SelectItem value="custom">
                      Provider riêng (Vault BYOK)
                    </SelectItem>
                    <SelectItem value="disabled">
                      Tắt hoàn toàn Trợ lý AI
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {aiMode === "custom" && (
                <div className="flex flex-col gap-4 rounded-xl border border-border bg-muted/40 p-4">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="ai-base-url">
                      Approved Provider Endpoint
                    </Label>
                    <Select
                      value={aiBaseUrl}
                      onValueChange={(val) => {
                        setAiBaseUrl(val);
                        setProofId(null);
                      }}
                    >
                      <SelectTrigger
                        id="ai-base-url"
                        className="min-h-11 text-sm"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {initialAiSettings.approved_providers.map((p) => (
                          <SelectItem key={p.id} value={p.base_url}>
                            {p.label} ({p.base_url})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-2">
                    <Label htmlFor="ai-api-key">
                      API Key (chỉ ghi, tự xóa khỏi ô nhập sau khi lưu)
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
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="ai-model-select">Chọn Model</Label>
                      <Select
                        value={selectedModel}
                        onValueChange={(v) => {
                          setSelectedModel(v);
                          setProofId(null);
                        }}
                      >
                        <SelectTrigger
                          id="ai-model-select"
                          className="min-h-11 text-sm"
                        >
                          <SelectValue placeholder="Chọn model..." />
                        </SelectTrigger>
                        <SelectContent>
                          {availableModels.map((m) => (
                            <SelectItem key={m} value={m}>
                              {m}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <Button
                    type="button"
                    variant="secondary"
                    disabled={aiBusy || !aiApiKey.trim()}
                    onClick={() => void handleTestAiProvider()}
                    className="min-h-11 w-fit gap-2"
                  >
                    {aiBusy ? (
                      <Loader2
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Sparkles className="size-4" aria-hidden="true" />
                    )}
                    <span>Kiểm tra kết nối &amp; tải models</span>
                  </Button>
                </div>
              )}

              <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
                <div>
                  <Label
                    htmlFor="allow-editors-switch"
                    className="text-sm font-medium"
                  >
                    Cho phép thành viên Chỉnh sửa (Editor) dùng chung AI
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Mỗi thành viên vẫn giữ hội thoại riêng tư; chỉ chia sẻ hạn
                    mức lượt gọi của space.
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
                className="h-12 w-full px-6 sm:w-fit"
              >
                Lưu cấu hình AI
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      )}

      {/* Owner Google Sheets & Lifecycle Tab */}
      {isOwner && initialSheetsStatus && (
        <TabsContent value="integrations" className="mt-0 flex min-w-0 flex-col gap-4 sm:gap-6">
          <Card className="max-w-2xl border-border bg-card shadow-none">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2">
                  <FileSpreadsheet
                    className="size-5 text-primary"
                    aria-hidden="true"
                  />
                  <span>Đồng bộ một chiều Google Sheets</span>
                </CardTitle>
                <Badge
                  variant={
                    initialSheetsStatus.feature_enabled ? "default" : "outline"
                  }
                >
                  {initialSheetsStatus.feature_enabled
                    ? "Sẵn sàng kết nối"
                    : "Đang tắt trên môi trường hiện tại"}
                </Badge>
              </div>
              <CardDescription>
                {initialSheetsStatus.disclosures.one_way_only}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 text-sm">
              <p className="rounded-xl bg-muted/60 p-3.5 text-xs leading-relaxed text-muted-foreground">
                {initialSheetsStatus.disclosures.external_acl}
              </p>
              {!isRecentReauth && initialSheetsStatus.feature_enabled && <Alert><AlertTitle>Xác thực trước khi quản lý Google Sheets</AlertTitle><AlertDescription className="flex flex-col items-start gap-3">Kết nối hoặc ngắt kết nối cần xác thực Google mới trong 5 phút.
                <Button type="button" variant="outline" onClick={()=>void handleTriggerReauth()}>Xác thực lại với Google</Button>
              </AlertDescription></Alert>}
              {sheetsError && <Alert variant="destructive"><AlertDescription>{sheetsError}</AlertDescription></Alert>}

              {!initialSheetsStatus.feature_enabled ? (
                <p className="text-sm text-muted-foreground">
                  Google Sheets hiện chưa sẵn sàng. Bạn vẫn có thể xuất tệp CSV bất kỳ lúc nào
                  tại mục Thống kê.
                </p>
              ) : initialSheetsStatus.connection && initialSheetsStatus.connection.state !== "disconnected" ? (
                <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      {initialSheetsStatus.connection.spreadsheet_title ??
                        "Đã ủy quyền tài khoản Google"}
                    </span>
                    <Badge variant="secondary">
                      {initialSheetsStatus.connection.state}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Hàng đợi đang chờ:{" "}
                    {initialSheetsStatus.connection.pending_count}
                  </p>
                  {initialSheetsStatus.connection.spreadsheet_url && <a href={initialSheetsStatus.connection.spreadsheet_url} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-4">Mở bảng tính trên Google Sheets</a>}
                  {initialSheetsStatus.connection.last_synced_at && <p className="text-xs text-muted-foreground">Đồng bộ gần nhất: {new Date(initialSheetsStatus.connection.last_synced_at).toLocaleString("vi-VN")}</p>}
                  {!initialSheetsStatus.connection.spreadsheet_id && <div className="flex flex-col gap-3"><Label htmlFor="sheets-title">Tên bảng tính mới</Label><Input id="sheets-title" value={sheetTitle} onChange={e=>setSheetTitle(e.target.value)} maxLength={180} className="min-h-11 text-base" /><Button type="button" disabled={sheetsBusy || !isRecentReauth || space.status!=="active"} onClick={()=>void sheetAction("PUT","/destination",{mode:"create_new",spreadsheet_title:sheetTitle})}>Tạo bảng tính và đồng bộ khoản chi</Button></div>}
                  {!initialSheetsStatus.connection.spreadsheet_id && initialSheetsStatus.picker_configured && <GoogleSheetsPicker
                    spaceId={space.id} disabled={sheetsBusy || !isRecentReauth || space.status !== "active"}
                    onSelected={file => sheetAction("PUT", "/destination", { mode: "select_existing", spreadsheet_id: file.id, spreadsheet_title: file.name })}
                  />}
                  <div className="flex items-center justify-between gap-3"><Label htmlFor="sheets-notes">Xuất cả ghi chú khoản chi</Label><Switch id="sheets-notes" checked={initialSheetsStatus.connection.include_notes} disabled={sheetsBusy || !isRecentReauth} onCheckedChange={value=>void sheetAction("PATCH","/settings",{include_notes:value,expected_version:initialSheetsStatus.connection!.version})} /></div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" disabled={sheetsBusy || !initialSheetsStatus.connection.spreadsheet_id || space.status!=="active"} onClick={()=>void sheetAction("POST","/resync")}>Đồng bộ lại</Button>
                    <Button type="button" variant="outline" onClick={()=>router.refresh()}>Làm mới trạng thái</Button>
                    <AlertDialog><AlertDialogTrigger asChild><Button type="button" variant="outline" disabled={sheetsBusy || !isRecentReauth}>Ngắt kết nối</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Ngắt Google Sheets?</AlertDialogTitle><AlertDialogDescription>Dừng đồng bộ và xóa refresh credential của Voyara. Bảng tính đã xuất vẫn ở Google Drive của bạn.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Hủy</AlertDialogCancel><AlertDialogAction onClick={()=>void sheetAction("DELETE","")}>Ngắt kết nối</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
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
                          : "Không thể khởi tạo kết nối Google Sheets.",
                      );
                    }
                  }}
                  className="min-h-11 w-fit"
                >
                  Kết nối tài khoản Google Sheets
                </Button>
              )}
            </CardContent>
          </Card>

          <Card className="max-w-2xl border-border bg-card shadow-none">
            <CardHeader>
              <CardTitle>Lưu trữ &amp; xóa chuyến đi</CardTitle>
              <CardDescription>
                Chuyến đi lưu trữ chuyển sang chế độ chỉ đọc và vẫn tính vào hạn
                mức 2 space sở hữu.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={lifecycleBusy}
                onClick={() => void handleArchiveToggle()}
                className="min-h-11 gap-2 border-input bg-card"
              >
                <Archive className="size-4" aria-hidden="true" />
                <span>
                  {space.status === "active"
                    ? "Lưu trữ chuyến đi"
                    : "Mở lại chuyến đi"}
                </span>
              </Button>

              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={lifecycleBusy}
                    className="min-h-11 gap-2"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    <span>Xóa mềm chuyến đi</span>
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      Xóa chuyến đi {space.name}?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      Chuyến đi sẽ bị ẩn ngay lập tức, thu hồi mọi liên kết mời,
                      xóa khóa AI trong Vault và ngắt kết nối Google Sheets. Bạn
                      có 30 ngày để khôi phục nếu còn suất sở hữu.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="min-h-11">
                      Hủy
                    </AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => void handleDeleteSpace()}
                      className="min-h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      Xác nhận xóa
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
