"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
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
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { CurrencyCombobox } from "@/components/shared/currency-combobox";
import { TimezonePicker } from "@/components/shared/timezone-picker";
import { MoneyInput } from "@/components/shared/money-input";
import { ShareSpaceSheet } from "@/components/shared/share-space-sheet";
import { minorToMajorDecimalString } from "@/lib/money";
import { apiFetch } from "@/lib/api-client";

interface SpaceDetailForSettings {
  id: string;
  name: string;
  description: string | null;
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
  const isOwner = space.role === "owner";
  const homeFrozen = Boolean(space.ledger_started_at);

  // General form state
  const [name, setName] = React.useState(space.name);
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
  const [aiBusy, setAiBusy] = React.useState(false);

  const [lifecycleBusy, setLifecycleBusy] = React.useState(false);

  const handleTriggerReauth = async () => {
    const res = await apiFetch<{ authorize_url: string }>(
      "/api/v1/auth/reauth",
      {
        method: "POST",
        body: { return_path: `/s/${space.id}/settings` },
      },
    );
    window.location.assign(res.authorize_url);
  };

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGeneral(true);
    try {
      const tripCodes = Array.from(
        new Set([
          ...space.trip_currencies,
          defaultTripCurrency.toUpperCase(),
          homeCurrency.toUpperCase(),
        ]),
      );
      await apiFetch(`/api/v1/spaces/${encodeURIComponent(space.id)}`, {
        method: "PATCH",
        body: {
          expected_version: space.version,
          name: name.trim(),
          start_date: startDate,
          end_date: endDate,
          home_currency_code: homeFrozen ? undefined : homeCurrency,
          trip_currency_codes: tripCodes,
          default_currency_code: defaultTripCurrency,
          budget_home_minor: budgetMinor,
          timezone,
        },
      });
      toast.success("Đã cập nhật thông tin chuyến đi.");
      router.refresh();
    } catch (err) {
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
      await apiFetch(
        `/api/v1/spaces/${encodeURIComponent(space.id)}/${endpoint}`,
        {
          method: "POST",
          body: { expected_version: space.version },
        },
      );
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
        body: { expected_version: space.version },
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
    <Tabs defaultValue="general" className="flex flex-col gap-6">
      <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1.5 bg-muted p-1.5">
        <TabsTrigger value="general" className="min-h-11 px-4">
          Chung &amp; tiền tệ
        </TabsTrigger>
        <TabsTrigger value="members" className="min-h-11 px-4">
          Thành viên ({space.members.length})
        </TabsTrigger>
        {isOwner && (
          <>
            <TabsTrigger value="ai" className="min-h-11 px-4">
              Trợ lý AI
            </TabsTrigger>
            <TabsTrigger value="integrations" className="min-h-11 px-4">
              Google Sheets &amp; vòng đời
            </TabsTrigger>
          </>
        )}
      </TabsList>

      {/* General & Currencies Tab */}
      <TabsContent value="general">
        <Card className="max-w-2xl border-border bg-card shadow-none">
          <CardHeader>
            <CardTitle>Thông tin chuyến đi &amp; tiền tệ</CardTitle>
            <CardDescription>
              {isOwner
                ? "Chỉnh sửa lịch trình, ngân sách và tiền tệ điểm đến."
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
                  onChange={(e) => setName(e.target.value)}
                  className="min-h-11 text-base"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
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
                  <span className="text-sm font-medium text-foreground">
                    Tiền tệ gốc (Home currency)
                  </span>
                  {homeFrozen && (
                    <Badge variant="outline" className="gap-1">
                      <Lock className="size-3" aria-hidden="true" />
                      Đã cố định sau khoản chi đầu tiên
                    </Badge>
                  )}
                </div>
                <CurrencyCombobox
                  id="set-home-currency"
                  label="Mã tiền tệ gốc"
                  value={homeCurrency}
                  disabled={
                    !isOwner || homeFrozen || space.status === "archived"
                  }
                  onChange={setHomeCurrency}
                />
              </div>

              <CurrencyCombobox
                id="set-trip-currency"
                label="Ngoại tệ mặc định trong chuyến đi"
                value={defaultTripCurrency}
                disabled={!isOwner || space.status === "archived"}
                onChange={setDefaultTripCurrency}
              />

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
                  className="min-h-11 w-fit px-6"
                >
                  {savingGeneral ? "Đang lưu..." : "Lưu thay đổi"}
                </Button>
              )}
            </form>
          </CardContent>
        </Card>
      </TabsContent>

      {/* Members & Sharing Tab */}
      <TabsContent value="members">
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
        <TabsContent value="ai">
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
                className="min-h-11 w-fit px-6"
              >
                Lưu cấu hình AI
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      )}

      {/* Owner Google Sheets & Lifecycle Tab */}
      {isOwner && initialSheetsStatus && (
        <TabsContent value="integrations" className="flex flex-col gap-6">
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

              {!initialSheetsStatus.feature_enabled ? (
                <p className="text-sm text-muted-foreground">
                  Tính năng xuất tự động sang Google Sheets đang đặt{" "}
                  <code>GOOGLE_SHEETS_ENABLED=false</code> theo cấu hình an toàn
                  mặc định. Bạn vẫn có thể xuất tệp CSV đầy đủ bất kỳ lúc nào
                  tại mục Thống kê.
                </p>
              ) : initialSheetsStatus.connection ? (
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
